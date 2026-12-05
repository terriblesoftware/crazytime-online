//! Timers as data.
//!
//! Game logic never spawns tasks or sleeps. It asks for a timer by key; the lobby task (or the
//! test simulator) executes the request and later feeds back a `TimerFired { key, generation }`.
//! Setting a key again supersedes the previous timer, and a fired timer only counts if its
//! generation is still the current one, so a stale timer can never fire into a newer round.

use std::{collections::HashMap, time::Duration};

use crate::{SessionId, lobby::PlayerId};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum TimerKey {
    /// a disconnected session is removed from the lobby when this fires
    Disconnect(SessionId),
    /// nobody did the expected thing in time
    ActionTimeout,
    AutoStartRound,
    AutoStartMatch,
    /// a dev bot thinks about its next action
    Bot(PlayerId),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TimerCommand {
    Set {
        key: TimerKey,
        delay: Duration,
        generation: u64,
    },
    Cancel(TimerKey),
}

#[derive(Debug, Default)]
pub struct Timers {
    next_generation: u64,
    active: HashMap<TimerKey, u64>,
    commands: Vec<TimerCommand>,
}

impl Timers {
    /// (re)starts the timer for `key`, superseding any previous one
    pub fn set(&mut self, key: TimerKey, delay: Duration) {
        self.next_generation += 1;
        let generation = self.next_generation;
        self.active.insert(key, generation);
        self.commands.push(TimerCommand::Set {
            key,
            delay,
            generation,
        });
    }

    pub fn cancel(&mut self, key: TimerKey) {
        if self.active.remove(&key).is_some() {
            self.commands.push(TimerCommand::Cancel(key));
        }
    }

    pub fn is_active(&self, key: TimerKey) -> bool {
        self.active.contains_key(&key)
    }

    /// returns true (and forgets the timer) if this firing is the current timer for `key`
    pub fn accept_fired(&mut self, key: TimerKey, generation: u64) -> bool {
        if self.active.get(&key) == Some(&generation) {
            self.active.remove(&key);
            true
        } else {
            false
        }
    }

    /// commands produced since the last call, for the executor
    pub fn drain_commands(&mut self) -> Vec<TimerCommand> {
        std::mem::take(&mut self.commands)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn superseded_timers_are_ignored() {
        let mut timers = Timers::default();
        timers.set(TimerKey::ActionTimeout, Duration::from_secs(10));
        timers.set(TimerKey::ActionTimeout, Duration::from_secs(10));
        let commands = timers.drain_commands();
        let generations: Vec<u64> = commands
            .iter()
            .map(|command| match command {
                TimerCommand::Set { generation, .. } => *generation,
                TimerCommand::Cancel(_) => unreachable!(),
            })
            .collect();
        assert!(!timers.accept_fired(TimerKey::ActionTimeout, generations[0]));
        assert!(timers.accept_fired(TimerKey::ActionTimeout, generations[1]));
        // fires only once
        assert!(!timers.accept_fired(TimerKey::ActionTimeout, generations[1]));
    }

    #[test]
    fn cancelled_timers_are_ignored() {
        let mut timers = Timers::default();
        timers.set(TimerKey::AutoStartRound, Duration::from_secs(3));
        let Some(TimerCommand::Set { generation, .. }) = timers.drain_commands().pop() else {
            unreachable!()
        };
        timers.cancel(TimerKey::AutoStartRound);
        assert_eq!(
            timers.drain_commands(),
            vec![TimerCommand::Cancel(TimerKey::AutoStartRound)]
        );
        assert!(!timers.accept_fired(TimerKey::AutoStartRound, generation));
        // cancelling an inactive timer emits nothing
        timers.cancel(TimerKey::AutoStartRound);
        assert!(timers.drain_commands().is_empty());
    }
}
