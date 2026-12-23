use miniz_oxide::deflate::compress_to_vec_zlib;
use miniz_oxide::inflate::decompress_to_vec_zlib_with_limit;

pub const MAIN_VERSION: u16 = 1;
const HEADER_BYTES: usize = 16;
const MOST_SECTIONS: usize = 64;
const MOST_SECTION_BYTES: usize = 128 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum PackageError {
    #[error("the file is not a city package")]
    NotAPackage,
    #[error("the package needs a newer version of the application")]
    NewerVersion,
    #[error("the package is damaged")]
    Damaged,
}

pub type Result<T> = std::result::Result<T, PackageError>;

pub(crate) fn seal(mark: &[u8; 4], sections: &[(u16, Vec<u8>)]) -> Vec<u8> {
    let mut body = Vec::new();
    for (id, raw) in sections {
        let packed = compress_to_vec_zlib(raw, 9);
        body.extend_from_slice(&id.to_le_bytes());
        body.extend_from_slice(&(raw.len() as u32).to_le_bytes());
        body.extend_from_slice(&(packed.len() as u32).to_le_bytes());
        body.extend_from_slice(&packed);
    }
    let mut sealed = Vec::with_capacity(HEADER_BYTES + body.len());
    sealed.extend_from_slice(mark);
    sealed.extend_from_slice(&MAIN_VERSION.to_le_bytes());
    sealed.extend_from_slice(&(sections.len() as u16).to_le_bytes());
    sealed.extend_from_slice(&(body.len() as u32).to_le_bytes());
    sealed.extend_from_slice(&crc32fast::hash(&body).to_le_bytes());
    sealed.extend_from_slice(&body);
    sealed
}

pub(crate) struct Sections(Vec<(u16, Vec<u8>)>);

impl Sections {
    pub fn open(mark: &[u8; 4], bytes: &[u8]) -> Result<Self> {
        if bytes.get(..4) != Some(mark.as_slice()) {
            return Err(PackageError::NotAPackage);
        }
        let mut header = Reader::new(bytes.get(4..HEADER_BYTES).ok_or(PackageError::Damaged)?);
        let version = u16::from_le_bytes(header.array()?);
        let count = usize::from(u16::from_le_bytes(header.array()?));
        let length = u32::from_le_bytes(header.array()?) as usize;
        let checksum = u32::from_le_bytes(header.array()?);
        if version > MAIN_VERSION {
            return Err(PackageError::NewerVersion);
        }
        let body = &bytes[HEADER_BYTES..];
        if version == 0
            || count > MOST_SECTIONS
            || body.len() != length
            || crc32fast::hash(body) != checksum
        {
            return Err(PackageError::Damaged);
        }

        let mut reader = Reader::new(body);
        let mut sections = Vec::with_capacity(count);
        for _ in 0..count {
            let id = u16::from_le_bytes(reader.array()?);
            let raw_length = u32::from_le_bytes(reader.array()?) as usize;
            let packed_length = u32::from_le_bytes(reader.array()?) as usize;
            let packed = reader.take(packed_length)?;
            if raw_length > MOST_SECTION_BYTES || sections.iter().any(|(other, _)| *other == id) {
                return Err(PackageError::Damaged);
            }
            let raw = decompress_to_vec_zlib_with_limit(packed, raw_length)
                .map_err(|_| PackageError::Damaged)?;
            if raw.len() != raw_length {
                return Err(PackageError::Damaged);
            }
            sections.push((id, raw));
        }
        reader.finish()?;
        Ok(Self(sections))
    }

    pub fn read<T>(&self, id: u16, read: impl FnOnce(&mut Reader<'_>) -> Result<T>) -> Result<T> {
        let (_, raw) = self
            .0
            .iter()
            .find(|(section, _)| *section == id)
            .ok_or(PackageError::Damaged)?;
        let mut reader = Reader::new(raw);
        let value = read(&mut reader)?;
        reader.finish()?;
        Ok(value)
    }
}

pub(crate) struct Reader<'a> {
    left: &'a [u8],
}

impl<'a> Reader<'a> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self { left: bytes }
    }

    pub fn take(&mut self, length: usize) -> Result<&'a [u8]> {
        let (taken, left) = self
            .left
            .split_at_checked(length)
            .ok_or(PackageError::Damaged)?;
        self.left = left;
        Ok(taken)
    }

    fn array<const N: usize>(&mut self) -> Result<[u8; N]> {
        self.take(N)?.try_into().map_err(|_| PackageError::Damaged)
    }

    pub fn byte(&mut self) -> Result<u8> {
        Ok(self.array::<1>()?[0])
    }

    pub fn unsigned(&mut self) -> Result<u32> {
        let mut value = 0u32;
        for shift in (0..35).step_by(7) {
            let byte = self.byte()?;
            let bits = u32::from(byte & 0x7f);
            if shift == 28 && bits > 0x0f {
                return Err(PackageError::Damaged);
            }
            value |= bits << shift;
            if byte & 0x80 == 0 {
                return Ok(value);
            }
        }
        Err(PackageError::Damaged)
    }

    pub fn short(&mut self) -> Result<u16> {
        u16::try_from(self.unsigned()?).map_err(|_| PackageError::Damaged)
    }

    pub fn signed(&mut self) -> Result<i32> {
        let value = self.unsigned()?;
        Ok((value >> 1) as i32 ^ -((value & 1) as i32))
    }

    pub fn count(&mut self) -> Result<usize> {
        let count = self.unsigned()? as usize;
        if count > self.left.len() {
            return Err(PackageError::Damaged);
        }
        Ok(count)
    }

    pub fn list<T>(&mut self, mut read: impl FnMut(&mut Self) -> Result<T>) -> Result<Vec<T>> {
        let count = self.count()?;
        (0..count).map(|_| read(self)).collect()
    }

    pub fn text(&mut self) -> Result<String> {
        let length = self.count()?;
        String::from_utf8(self.take(length)?.to_vec()).map_err(|_| PackageError::Damaged)
    }

    pub fn texts(&mut self) -> Result<Vec<String>> {
        let mut previous: Vec<u8> = Vec::new();
        self.list(|reader| {
            let shared = reader.unsigned()? as usize;
            let length = reader.count()?;
            if shared > previous.len() {
                return Err(PackageError::Damaged);
            }
            previous.truncate(shared);
            previous.extend_from_slice(reader.take(length)?);
            String::from_utf8(previous.clone()).map_err(|_| PackageError::Damaged)
        })
    }

    pub fn finish(&self) -> Result<()> {
        if self.left.is_empty() {
            Ok(())
        } else {
            Err(PackageError::Damaged)
        }
    }
}

#[derive(Default)]
pub(crate) struct Writer(pub Vec<u8>);

impl Writer {
    pub fn byte(&mut self, value: u8) {
        self.0.push(value);
    }

    pub fn unsigned(&mut self, mut value: u32) {
        while value >= 0x80 {
            self.byte(value as u8 | 0x80);
            value >>= 7;
        }
        self.byte(value as u8);
    }

    pub fn signed(&mut self, value: i32) {
        self.unsigned((value << 1 ^ value >> 31) as u32);
    }

    pub fn list<T>(&mut self, items: &[T], mut write: impl FnMut(&mut Self, &T)) {
        self.unsigned(items.len() as u32);
        for item in items {
            write(self, item);
        }
    }

    pub fn text(&mut self, value: &str) {
        self.unsigned(value.len() as u32);
        self.0.extend_from_slice(value.as_bytes());
    }

    pub fn texts<'t>(&mut self, values: impl ExactSizeIterator<Item = &'t str>) {
        self.unsigned(values.len() as u32);
        let mut previous: &[u8] = &[];
        for value in values {
            let bytes = value.as_bytes();
            let shared = previous
                .iter()
                .zip(bytes)
                .take_while(|(left, right)| left == right)
                .count();
            self.unsigned(shared as u32);
            self.unsigned((bytes.len() - shared) as u32);
            self.0.extend_from_slice(&bytes[shared..]);
            previous = bytes;
        }
    }
}
