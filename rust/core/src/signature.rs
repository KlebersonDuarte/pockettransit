use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};

use crate::hexadecimal;

/// Secret of the person who publishes the cities. It never enters the application or the server.
pub struct SecretKey {
    id: String,
    key: SigningKey,
}

impl SecretKey {
    pub fn new(id: &str, secret: &str) -> Option<Self> {
        Some(Self {
            id: id.to_owned(),
            key: SigningKey::from_bytes(&hexadecimal::read(secret)?),
        })
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn public(&self) -> String {
        hexadecimal::write(self.key.verifying_key().as_bytes())
    }

    pub fn sign(&self, text: &str) -> String {
        hexadecimal::write(&self.key.sign(text.as_bytes()).to_bytes())
    }
}

/// Name and public key of somebody whose cities can be installed.
pub type TrustedKey = (&'static str, &'static str);

pub fn is_authentic(text: &str, key_id: &str, signature: &str, trusted: &[TrustedKey]) -> bool {
    let check = || {
        let (_, public) = trusted.iter().find(|(id, _)| *id == key_id)?;
        let public = VerifyingKey::from_bytes(&hexadecimal::read(public)?).ok()?;
        let signature = Signature::from_bytes(&hexadecimal::read(signature)?);
        public.verify_strict(text.as_bytes(), &signature).ok()
    };
    check().is_some()
}

#[cfg(test)]
mod tests {
    use super::*;

    // First test of RFC 8032, section 7.1.
    const SECRET: &str = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
    const PUBLIC: &str = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";
    const OF_NOTHING: &str = "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155\
                              5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b";
    const TRUSTED: &[TrustedKey] = &[("other", SECRET), ("a", PUBLIC)];

    #[test]
    fn follows_the_standard() {
        let key = SecretKey::new("a", SECRET).unwrap();
        assert_eq!(key.public(), PUBLIC);
        assert_eq!(key.sign(""), OF_NOTHING);
        assert!(is_authentic("", "a", OF_NOTHING, TRUSTED));
    }

    #[test]
    fn refuses_every_changed_bit() {
        let text = r#"{"city":"vila"}"#;
        let key = SecretKey::new("a", SECRET).unwrap();
        let signature = key.sign(text);
        assert!(is_authentic(text, "a", &signature, TRUSTED));

        for bit in 0..text.len() * 7 {
            let mut changed = text.as_bytes().to_vec();
            changed[bit / 7] ^= 1 << (bit % 7);
            let changed = String::from_utf8(changed).unwrap();
            assert!(!is_authentic(&changed, "a", &signature, TRUSTED));
        }
        let bytes: [u8; 64] = hexadecimal::read(&signature).unwrap();
        for bit in 0..512 {
            let mut changed = bytes;
            changed[bit / 8] ^= 1 << (bit % 8);
            let changed = hexadecimal::write(&changed);
            assert!(!is_authentic(text, "a", &changed, TRUSTED));
        }
    }

    #[test]
    fn refuses_other_keys_and_garbage() {
        let signature = SecretKey::new("a", SECRET).unwrap().sign("text");
        assert!(!is_authentic("text", "b", &signature, TRUSTED));
        assert!(!is_authentic("text", "other", &signature, TRUSTED));
        assert!(!is_authentic("text", "a", &signature, &[]));
        for garbage in ["", "00", "ção", &signature[1..], &format!("{signature}00")] {
            assert!(!is_authentic("text", "a", garbage, TRUSTED));
        }
        assert!(SecretKey::new("a", "short").is_none());
    }
}
