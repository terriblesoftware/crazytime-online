//! Wire-format helpers shared by all protocol types.
//!
//! Durations cross the wire as whole milliseconds (`number` in TypeScript) so clients never
//! have to understand Rust's `{secs, nanos}` / `[secs, nanos]` representations.

/// `std::time::Duration` <-> integer milliseconds
pub mod duration_ms {
    use serde::{Deserialize, Deserializer, Serializer};
    use std::time::Duration;

    pub fn serialize<S: Serializer>(value: &Duration, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_u64(value.as_millis().try_into().unwrap_or(u64::MAX))
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Duration, D::Error> {
        Ok(Duration::from_millis(u64::deserialize(deserializer)?))
    }
}

/// `Option<std::time::Duration>` <-> integer milliseconds or `null`
pub mod duration_ms_opt {
    use serde::{Deserialize, Deserializer, Serializer};
    use std::time::Duration;

    pub fn serialize<S: Serializer>(
        value: &Option<Duration>,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        match value {
            Some(duration) => super::duration_ms::serialize(duration, serializer),
            None => serializer.serialize_none(),
        }
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(
        deserializer: D,
    ) -> Result<Option<Duration>, D::Error> {
        Ok(Option::<u64>::deserialize(deserializer)?.map(Duration::from_millis))
    }
}

/// `chrono::Duration` (signed) <-> integer milliseconds
pub mod time_delta_ms {
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(
        value: &chrono::Duration,
        serializer: S,
    ) -> Result<S::Ok, S::Error> {
        serializer.serialize_i64(value.num_milliseconds())
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(
        deserializer: D,
    ) -> Result<chrono::Duration, D::Error> {
        Ok(chrono::Duration::milliseconds(i64::deserialize(
            deserializer,
        )?))
    }
}

#[cfg(test)]
mod tests {
    use crate::game::LobbySettings;

    #[test]
    fn durations_serialize_as_milliseconds() {
        let json = serde_json::to_value(LobbySettings::default()).unwrap();
        assert_eq!(json["expected_error_reaction_time"], 2000);
        assert_eq!(json["action_timeout_rate"], 10_000);
        assert_eq!(json["auto_start_match"], serde_json::Value::Null);
        assert_eq!(json["auto_start_round"], 3000);
    }

    #[test]
    fn durations_round_trip() {
        let settings = LobbySettings {
            auto_start_round: None,
            ..Default::default()
        };
        let json = serde_json::to_string(&settings).unwrap();
        let back: LobbySettings = serde_json::from_str(&json).unwrap();
        assert_eq!(back.auto_start_round, None);
        assert_eq!(back.action_timeout_rate, settings.action_timeout_rate);
        assert_eq!(
            back.expected_error_reaction_time,
            settings.expected_error_reaction_time
        );
    }
}
