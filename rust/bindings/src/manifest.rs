use serde::Deserialize;
use transit_core::signature::{TrustedKey, is_authentic};

use crate::city::CoreError;

/// The second key replaces the first one if it is ever lost.
const TRUSTED_KEYS: &[TrustedKey] = &[
    (
        "2026-a",
        "8249a4950621f34bda80b6ce1b664b276dcd86f68288fc1069bacd7573179b09",
    ),
    (
        "2026-b",
        "1155f9e80d505f0df2f0344cdf72de8f4de911369192a98d80cf835a0bed33b0",
    ),
];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Envelope {
    payload: String,
    key_id: String,
    signature: String,
}

/// Returns the description of a city only when somebody known signed it.
#[uniffi::export]
pub fn open_manifest(envelope: &str) -> Result<String, CoreError> {
    open(envelope, TRUSTED_KEYS)
}

fn open(envelope: &str, trusted: &[TrustedKey]) -> Result<String, CoreError> {
    let Envelope {
        payload,
        key_id,
        signature,
    } = serde_json::from_str(envelope).map_err(|_| CoreError::Unreadable)?;
    if is_authentic(&payload, &key_id, &signature, trusted) {
        Ok(payload)
    } else {
        Err(CoreError::Unknown)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};
    use transit_core::signature::SecretKey;

    use super::*;

    fn signed(payload: &str) -> (Value, String) {
        let key = SecretKey::new("village", &"17".repeat(32)).unwrap();
        let envelope = json!({
            "payload": payload, "keyId": key.id(), "signature": key.sign(payload),
        });
        (envelope, key.public())
    }

    #[test]
    fn opens_only_what_a_trusted_key_signed() {
        let (envelope, public) = signed("{\"city\":\"vila\"}");
        let trusted = [("village", public.leak() as &str)];
        let answer = |envelope: &Value| open(&envelope.to_string(), &trusted);
        assert_eq!(answer(&envelope).unwrap(), "{\"city\":\"vila\"}");
        assert_eq!(
            open_manifest(&envelope.to_string()),
            Err(CoreError::Unknown)
        );
        for (field, value) in [
            ("payload", "{\"city\":\"outra\"}"),
            ("keyId", "2026-a"),
            ("signature", ""),
        ] {
            let mut changed = envelope.clone();
            changed[field] = value.into();
            assert_eq!(answer(&changed), Err(CoreError::Unknown), "{field}");
        }
    }

    #[test]
    fn refuses_what_is_not_a_signed_manifest() {
        for text in ["", "<html>login</html>", "{}", "{\"payload\":\"{}\"}", "[]"] {
            assert_eq!(open_manifest(text), Err(CoreError::Unreadable), "{text}");
        }
    }

    #[test]
    fn has_only_real_and_different_keys() {
        for (index, (id, public)) in TRUSTED_KEYS.iter().enumerate() {
            let others = &TRUSTED_KEYS[..index];
            assert!(
                others
                    .iter()
                    .all(|other| other.0 != *id && other.1 != *public)
            );
            assert_eq!(public.len(), 64);
            assert!(public.bytes().all(|digit| digit.is_ascii_hexdigit()));
        }
    }
}
