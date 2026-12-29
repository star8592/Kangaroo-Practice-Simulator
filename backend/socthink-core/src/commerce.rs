//! Internal activation-code cryptography. No public endpoint or payment trust.
use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, OsRng, Payload, rand_core::RngCore},
};
use hmac::{Hmac, Mac};
use sha2::Sha256;

pub struct CodeVault {
    cipher: Aes256Gcm,
    lookup_key: [u8; 32],
}
pub struct SealedCode {
    pub lookup: [u8; 32],
    pub ciphertext: Vec<u8>,
}
impl CodeVault {
    pub fn new(encryption_key: [u8; 32], lookup_key: [u8; 32]) -> Result<Self, &'static str> {
        if encryption_key == lookup_key || encryption_key == [0; 32] || lookup_key == [0; 32] {
            return Err("invalid or reused key");
        }
        Ok(Self {
            cipher: Aes256Gcm::new((&encryption_key).into()),
            lookup_key,
        })
    }
    pub fn lookup(&self, code: &str) -> Result<[u8; 32], &'static str> {
        if code.len() != 32 || !code.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("invalid code");
        }
        let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(&self.lookup_key).map_err(|_| "key")?;
        mac.update(code.to_ascii_lowercase().as_bytes());
        Ok(mac.finalize().into_bytes().into())
    }
    pub fn issue(&self, order_id: &str) -> Result<(String, SealedCode), &'static str> {
        if order_id.is_empty() {
            return Err("missing order");
        }
        let mut raw = [0u8; 16];
        let mut nonce = [0u8; 12];
        OsRng.try_fill_bytes(&mut raw).map_err(|_| "randomness")?;
        OsRng.try_fill_bytes(&mut nonce).map_err(|_| "randomness")?;
        let code = hex::encode(raw);
        let encrypted = self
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
                lookup: self.lookup(&code)?,
                ciphertext,
            },
        ))
    }
    pub fn recover(&self, order_id: &str, sealed: &SealedCode) -> Result<String, &'static str> {
        if sealed.ciphertext.len() != 60 {
            return Err("invalid ciphertext");
        }
        let raw = self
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
        if self.lookup(&code)? != sealed.lookup {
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
    fn independent_codes_and_keys() {
        let v = CodeVault::new([1; 32], [2; 32]).unwrap();
        assert_ne!(v.issue("a").unwrap().0, v.issue("a").unwrap().0);
        assert!(CodeVault::new([1; 32], [1; 32]).is_err());
        assert!(v.lookup("bad").is_err());
    }
}
