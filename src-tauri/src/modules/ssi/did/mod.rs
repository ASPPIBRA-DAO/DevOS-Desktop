pub mod did_key;

pub use self::did_key::{
    DID_KEY_PREFIX, DidKeyError, DidKeyIdentity, ED25519_MULTICODEC_PREFIX, decode_did_key,
    encode_did_key,
};
