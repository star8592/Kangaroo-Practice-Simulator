//! Internal activation-code cryptography. No public endpoint or payment trust.
use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, OsRng, Payload, rand_core::RngCore},
};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use std::collections::BTreeMap;

struct KeyMaterial {
    cipher: Aes256Gcm,
    lookup_key: [u8; 32],
}
pub struct CodeVault {
    versions: BTreeMap<i32, KeyMaterial>,
    current_version: i32,
}
pub struct SealedCode {
    pub lookup: [u8; 32],
    pub ciphertext: Vec<u8>,
}
impl CodeVault {
    pub fn new(encryption_key: [u8; 32], lookup_key: [u8; 32]) -> Result<Self, &'static str> {
        Self::new_versioned(1, vec![(1, encryption_key, lookup_key)])
    }

    pub fn new_versioned(
        current_version: i32,
        keys: Vec<(i32, [u8; 32], [u8; 32])>,
    ) -> Result<Self, &'static str> {
        if current_version < 1 || keys.is_empty() {
            return Err("missing key version");
        }
        let mut versions = BTreeMap::new();
        let mut seen_keys: Vec<[u8; 32]> = Vec::new();
        for (version, encryption_key, lookup_key) in keys {
            if version < 1
                || encryption_key == lookup_key
                || encryption_key == [0; 32]
                || lookup_key == [0; 32]
                || seen_keys.contains(&encryption_key)
                || seen_keys.contains(&lookup_key)
                || versions.contains_key(&version)
            {
                return Err("invalid or reused key");
            }
            seen_keys.push(encryption_key);
            seen_keys.push(lookup_key);
            versions.insert(
                version,
                KeyMaterial {
                    cipher: Aes256Gcm::new((&encryption_key).into()),
                    lookup_key,
                },
            );
        }
        if !versions.contains_key(&current_version) {
            return Err("current key version unavailable");
        }
        Ok(Self {
            versions,
            current_version,
        })
    }

    pub fn current_version(&self) -> i32 {
        self.current_version
    }

    fn digest_with(&self, code: &str, version: i32) -> Result<[u8; 32], &'static str> {
        if code.len() != 32 || !code.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("invalid code");
        }
        let material = self
            .versions
            .get(&version)
            .ok_or("key version unavailable")?;
        let mut mac =
            <Hmac<Sha256> as Mac>::new_from_slice(&material.lookup_key).map_err(|_| "key")?;
        mac.update(code.to_ascii_lowercase().as_bytes());
        Ok(mac.finalize().into_bytes().into())
    }

    pub fn lookup(&self, code: &str) -> Result<[u8; 32], &'static str> {
        self.digest_with(code, self.current_version)
    }

    pub fn lookup_all(&self, code: &str) -> Result<Vec<[u8; 32]>, &'static str> {
        self.versions
            .keys()
            .map(|version| self.digest_with(code, *version))
            .collect()
    }

    pub fn issue(&self, order_id: &str) -> Result<(String, SealedCode), &'static str> {
        self.issue_with_version(order_id, self.current_version)
    }

    pub fn issue_with_version(
        &self,
        order_id: &str,
        version: i32,
    ) -> Result<(String, SealedCode), &'static str> {
        if order_id.is_empty() {
            return Err("missing order");
        }
        let material = self
            .versions
            .get(&version)
            .ok_or("key version unavailable")?;
        let mut raw = [0u8; 16];
        let mut nonce = [0u8; 12];
        OsRng.try_fill_bytes(&mut raw).map_err(|_| "randomness")?;
        OsRng.try_fill_bytes(&mut nonce).map_err(|_| "randomness")?;
        let code = hex::encode(raw);
        let encrypted = material
            .cipher
            .encrypt(
                Nonce::from_slice(&nonce),
                Payload {
                    msg: code.as_bytes(),
                    aad: order_id.as_bytes(),
                },
            )
            .map_err(|_| "encrypt")?;
        let mut ciphertext = nonce.to_vec();
        ciphertext.extend(encrypted);
        Ok((
            code.clone(),
            SealedCode {
                lookup: self.digest_with(&code, version)?,
                ciphertext,
            },
        ))
    }

    pub fn recover(&self, order_id: &str, sealed: &SealedCode) -> Result<String, &'static str> {
        self.recover_with_version(order_id, sealed, self.current_version)
    }

    pub fn recover_with_version(
        &self,
        order_id: &str,
        sealed: &SealedCode,
        version: i32,
    ) -> Result<String, &'static str> {
        if sealed.ciphertext.len() != 60 {
            return Err("invalid ciphertext");
        }
        let material = self
            .versions
            .get(&version)
            .ok_or("key version unavailable")?;
        let raw = material
            .cipher
            .decrypt(
                Nonce::from_slice(&sealed.ciphertext[..12]),
                Payload {
                    msg: &sealed.ciphertext[12..],
                    aad: order_id.as_bytes(),
                },
            )
            .map_err(|_| "decrypt")?;
        let code = String::from_utf8(raw).map_err(|_| "encoding")?;
        if self.digest_with(&code, version)? != sealed.lookup {
            return Err("lookup mismatch");
        }
        Ok(code)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn roundtrip_and_order_binding() {
        let v = CodeVault::new([1; 32], [2; 32]).unwrap();
        let (code, mut sealed) = v.issue("order-1").unwrap();
        assert_eq!(v.recover("order-1", &sealed).unwrap(), code);
        assert_eq!(v.lookup(&code.to_uppercase()).unwrap(), sealed.lookup);
        assert!(v.recover("order-2", &sealed).is_err());
        sealed.ciphertext[20] ^= 1;
        assert!(v.recover("order-1", &sealed).is_err());
    }
    #[test]
    fn independent_codes_keys_and_rotation() {
        let v = CodeVault::new_versioned(2, vec![(1, [1; 32], [2; 32]), (2, [3; 32], [4; 32])])
            .unwrap();
        let (old_code, old_sealed) = v.issue_with_version("order-1", 1).unwrap();
        let (new_code, new_sealed) = v.issue("order-2").unwrap();
        assert_ne!(old_code, new_code);
        assert_eq!(
            v.recover_with_version("order-1", &old_sealed, 1).unwrap(),
            old_code
        );
        assert_eq!(
            v.recover_with_version("order-2", &new_sealed, 2).unwrap(),
            new_code
        );
        assert_eq!(v.lookup_all(&old_code).unwrap().len(), 2);
        assert!(CodeVault::new([1; 32], [1; 32]).is_err());
        assert!(CodeVault::new_versioned(3, vec![(1, [1; 32], [2; 32])]).is_err());
        assert!(v.lookup("bad").is_err());
    }
}
