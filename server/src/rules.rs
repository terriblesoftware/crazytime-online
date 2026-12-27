use std::{
    collections::{BTreeMap, HashSet},
    sync::Arc,
};
use ts_rs::TS;

use crate::{
    card::{Card, ClockType, Time},
    game::{
        GameContext,
        round::{
            ActionChain, ActionChainMoves, HitType, MisbeliefKind, TimeInterval, ValidCount,
            ValidInputPlayerMoveType,
        },
    },
    lobby::PlayerId,
};
use rand::{Rng, SeedableRng, seq::SliceRandom};
use serde::{Deserialize, Serialize};

/// Goes up by one with every change that judges any round differently (`just replay` tells); noted in
/// every round written down.
/// - 1: the first
/// - 2: the chaos rules turn round what all other rules together ask for, not plain counting
pub const RULES_VERSION: u32 = 2;

pub type CriteriaFn = Box<dyn Fn(&GameContext) -> bool + Send>;

pub struct Criteria {
    description: Description,
    handler: CriteriaFn,
}

impl Criteria {
    fn new(description: &str, handler: impl Fn(&GameContext) -> bool + Send + 'static) -> Self {
        Self {
            description: Description::new(description),
            handler: Box::new(handler),
        }
    }

    /// a test on the card that was just revealed (never met by a move without a card)
    fn card(description: &str, test: impl Fn(Card) -> bool + Send + 'static) -> Self {
        Self::new(description, move |ctx| {
            ctx.get_just_revealed_card().is_some_and(&test)
        })
    }

    fn clock(clock: ClockType) -> Self {
        Self::card(
            &format!("When the revealed card is of type {clock:?}"),
            move |card| card.clock == clock,
        )
    }

    /// (`label` is the time as printed in the rule's text)
    fn time(time: Time, label: &str) -> Self {
        Self::card(
            &format!("When the revealed cards shows {label}"),
            move |card| card.time == time,
        )
    }

    /// the cards of the last two turns compare equal by `key`
    fn same_as_previous<K: PartialEq>(
        description: &str,
        key: impl Fn(&Card) -> K + Send + 'static,
    ) -> Self {
        Self::new(description, move |ctx| {
            ctx.get_cards_of_last_n_turns(2)
                .is_some_and(|cards| key(&cards[0]) == key(&cards[1]))
        })
    }
}

pub type RuleEffectFn = Arc<dyn Fn(ActionChainMoves, &GameContext) -> ActionChain + Send + Sync>;

#[derive(Clone)]
pub struct RuleEffect {
    pub handler: RuleEffectFn,
    pub duration: RuleEffectDuration,
}

impl std::fmt::Debug for Criteria {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Criteria")
            .field("description", &self.description)
            .finish()
    }
}
impl std::fmt::Debug for RuleEffect {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("RuleEffect")
            .field("duration", &self.duration)
            .finish()
    }
}

impl RuleEffect {
    pub fn new(handler: RuleEffectFn, duration: RuleEffectDuration) -> Self {
        Self { handler, duration }
    }

    /// changes who moves next or what they must say, for the next move only
    fn on_moves(
        change: impl Fn(&mut ActionChainMoves, &GameContext) + Send + Sync + 'static,
    ) -> Self {
        Self::on_moves_for(RuleEffectDuration::ONCE, change)
    }

    fn on_moves_for(
        duration: RuleEffectDuration,
        change: impl Fn(&mut ActionChainMoves, &GameContext) + Send + Sync + 'static,
    ) -> Self {
        Self::new(
            Arc::new(move |mut moves, ctx| {
                change(&mut moves, ctx);
                moves.into_chain()
            }),
            duration,
        )
    }

    /// turns the round into a hit pile: `players` (given the table) must hit with `hit_type`
    fn hit(
        hit_type: HitType,
        players: impl Fn(&GameContext) -> Option<HashSet<PlayerId>> + Send + Sync + 'static,
    ) -> Self {
        Self::new(
            Arc::new(move |moves, ctx| match players(ctx) {
                Some(players) => ActionChain::Hit {
                    players,
                    hit_type,
                    done: HashSet::new(),
                },
                None => moves.into_chain(),
            }),
            RuleEffectDuration::ONCE,
        )
    }

    /// everyone hits with `hit_type`
    fn everyone_hits(hit_type: HitType) -> Self {
        Self::hit(hit_type, |ctx| Some(ctx.players.iter().copied().collect()))
    }
}

#[derive(Debug, Clone)]
pub enum RuleEffectDuration {
    RestOfRound,
    NTimes(usize),
}

impl RuleEffectDuration {
    pub const ONCE: Self = Self::NTimes(1);

    /// counts one use; returns true once it is used up
    pub fn decrease(&mut self) -> bool {
        match self {
            RuleEffectDuration::NTimes(n) => {
                *n = n.saturating_sub(1);
                *n == 0
            }
            RuleEffectDuration::RestOfRound => false,
        }
    }
}

#[derive(Debug)]
pub struct Rule {
    description: Description,
    effect: RuleEffect,
}

impl Rule {
    fn new(description: &str, effect: RuleEffect) -> Self {
        Self {
            description: Description::new(description),
            effect,
        }
    }
}

#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct RuleInfo {
    pub id: usize,
    rule: Description,
    criteria: Description,
}

// potential future support of multiple languages
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct Description {
    english: String,
}

impl Description {
    pub fn new(english: impl AsRef<str>) -> Self {
        Self {
            english: english.as_ref().to_string(),
        }
    }
}

/// every card a rule can be made of (without the two default rules'), in a fixed order: the ones that
/// are not in an active rule can be chosen for a new one
#[derive(Debug, Clone, Serialize, TS)]
#[ts(export)]
pub struct RuleCards {
    criteria: Vec<Description>,
    rules: Vec<Description>,
}

/// a rule by its cards: a criteria and an effect (their English texts, from `RuleCards`)
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ChosenRule {
    pub criteria: String,
    pub rule: String,
}

/// what a move activated: nothing, one rule, or a double rule (several match, none applies)
pub enum Activation {
    None,
    One(usize, RuleEffect),
    Double(Vec<usize>),
}

/// no more criteria or rule effects left to combine into a new rule
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RulePoolExhausted;

/// a chosen criteria or rule effect does not exist, or is in an active rule already
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RuleCardUnavailable;

#[derive(Debug)]
pub struct RuleManager {
    game_rules: BTreeMap<usize, (Criteria, Rule)>,
    next_game_rule_id: usize,
    // these are for selecting new active rules from
    criteria_pool: Vec<Criteria>,
    rule_pool: Vec<Rule>,
    cards: RuleCards,
}

/// the two rules every game starts with (ids 0 and 1): they stay, and everyone knows them
pub fn is_base_rule(id: usize) -> bool {
    id <= 1
}

/// the time plain counting expects next (ignoring any special rule)
fn counted_next(moves: &ActionChainMoves) -> Time {
    moves
        .move_manager
        .get_next_expected_time(moves.previous_moves.iter().rev().map(|m| &m.r#type))
}

/// the next move must say `time` (and lay a card)
fn say(moves: &mut ActionChainMoves, time: Time) {
    moves
        .move_manager
        .set_next_move(ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(
            time,
        )));
}

/// any time but the one they are supposed to say, whatever rule that comes from
fn anything_but_expected(moves: &mut ActionChainMoves, _: &GameContext) {
    moves.move_manager.anything_but = true;
}

/// the last time someone said, shifted by `interval`
fn said_plus(interval: TimeInterval) -> impl Fn(&mut ActionChainMoves, &GameContext) {
    move |moves, ctx| {
        if let Some(last) = ctx
            .get_previous_counts()
            .find_map(|count| Time::try_from(&count).ok())
        {
            say(moves, last.plus(&interval));
        }
    }
}

/// the top card of each revealed pile
fn visible_tops<'a>(ctx: &'a GameContext) -> impl Iterator<Item = (PlayerId, Card)> + 'a {
    ctx.revealed_card_stacks
        .iter()
        .filter_map(|(player, stack)| stack.last().map(|card| (*player, *card)))
}

impl RuleManager {
    pub fn new(rng: &mut impl Rng) -> Self {
        // the two rules every game starts with
        let game_rules = BTreeMap::from([
            (
                0,
                (
                    Criteria::new(
                        "When the current player says the same time as the card they revealed",
                        |ctx| {
                            ctx.get_just_said_count()
                                .zip(ctx.get_just_revealed_card())
                                .is_some_and(|(count, card)| {
                                    Time::try_from(&count).is_ok_and(|said| said == card.time)
                                })
                        },
                    ),
                    Rule::new(
                        "everyone should hit in the middle with one hand. the latest player loses the round",
                        RuleEffect::everyone_hits(HitType::Single),
                    ),
                ),
            ),
            (
                1,
                (
                    Criteria::clock(ClockType::TimeMachine),
                    Rule::new(
                        "from now on the count direction should reverse",
                        RuleEffect::on_moves(|moves, _| {
                            moves.move_manager.count_interval.toggle_direction();
                        }),
                    ),
                ),
            ),
        ]);

        // what new rules are made of: one criteria and one effect each, drawn at random
        let mut criteria_pool: Vec<Criteria> = vec![
            Criteria::clock(ClockType::Atomic),
            Criteria::clock(ClockType::Watch),
            Criteria::clock(ClockType::Hourglass),
            Criteria::clock(ClockType::Sun),
            Criteria::clock(ClockType::Chinese),
            Criteria::clock(ClockType::Yellow),
            Criteria::clock(ClockType::Purple),
            Criteria::time(Time::One, "01:00"),
            Criteria::time(Time::Two, "02:00"),
            Criteria::time(Time::Four, "04:00"),
            Criteria::time(Time::Five, "05:00"),
            Criteria::time(Time::Seven, "07:00"),
            Criteria::time(Time::Eleven, "11:00"),
            Criteria::time(Time::Twelve, "12:00"),
            Criteria::card("When the revealed cards shows xx:30", |card| {
                card.time.is_thirty()
            }),
            Criteria::same_as_previous(
                "When the revealed card has the same time as the previously revealed card",
                |card| card.time,
            ),
            Criteria::card(
                "When the revealed card's clock's hands are in a right angle",
                |card| card.is_right_angle(),
            ),
            Criteria::same_as_previous(
                "When the revealed card has the same clock as the previously revealed card",
                |card| card.clock,
            ),
        ];
        let mut rule_pool: Vec<Rule> = vec![
            Rule::new(
                "next player should count 01:00",
                RuleEffect::on_moves(|moves, _| say(moves, Time::One)),
            ),
            Rule::new(
                "next player is skipped in turn",
                RuleEffect::on_moves(|moves, ctx| {
                    if let Some(current) = ctx.current_player_index() {
                        let seats = ctx.players.len() as isize;
                        let next = (current as isize + 2 * moves.turn_manager.direction.0)
                            .rem_euclid(seats);
                        moves
                            .turn_manager
                            .set_next_player(ctx.players[next as usize]);
                    }
                }),
            ),
            Rule::new(
                "next player should count the same time as the current player just did",
                RuleEffect::on_moves(|moves, ctx| {
                    let next = match ctx.get_just_said_count().map(ValidCount::try_from) {
                        Some(Ok(said)) => ValidInputPlayerMoveType::CountAndLayCard(said),
                        _ => ValidInputPlayerMoveType::LayCard,
                    };
                    moves.move_manager.set_next_move(next);
                }),
            ),
            Rule::new(
                "next player should count the highest/latest time seen on the currently visible revealed cards",
                RuleEffect::on_moves(|moves, ctx| {
                    if let Some(highest) = visible_tops(ctx).map(|(_, card)| card.time).max() {
                        say(moves, highest);
                    }
                }),
            ),
            Rule::new(
                "next player should say the name of this rule",
                RuleEffect::on_moves(|moves, _| {
                    moves
                        .move_manager
                        .set_next_move(ValidInputPlayerMoveType::CountAndLayCard(
                            ValidCount::NameOfThisRule,
                        ));
                }),
            ),
            Rule::new(
                "next player should count the same time that was on the latest revealed card",
                RuleEffect::on_moves(|moves, ctx| {
                    // the newest card (get_previous_cards is newest first; this used to take the
                    // round's first card, unlike the rule's text)
                    if let Some(card) = ctx.get_previous_cards().next() {
                        say(moves, card.time);
                    }
                }),
            ),
            Rule::new(
                "the current player should play again",
                RuleEffect::on_moves(|moves, ctx| {
                    if let Some(current) = ctx.current_player() {
                        moves.turn_manager.set_next_player(current);
                    }
                }),
            ),
            Rule::new(
                "next player should not reveal a card",
                RuleEffect::on_moves(|moves, _| {
                    let expected = counted_next(moves);
                    moves
                        .move_manager
                        .set_next_move(ValidInputPlayerMoveType::Count(ValidCount::Time(expected)));
                }),
            ),
            Rule::new(
                "next player should say what they were supposed to say plus 30 minutes",
                RuleEffect::on_moves(|moves, _| {
                    let expected = counted_next(moves);
                    say(moves, expected.plus(&TimeInterval::THIRTYMINUTES));
                }),
            ),
            Rule::new(
                "next player should say what the last player said minus 3 hours",
                RuleEffect::on_moves(said_plus(TimeInterval::MINUSTHREEHOURS)),
            ),
            Rule::new(
                "next player should say what the last player said plus 2 hours",
                RuleEffect::on_moves(said_plus(TimeInterval::TWOHOURS)),
            ),
            Rule::new(
                "from now on the player direction is reversed",
                RuleEffect::on_moves(|moves, _| moves.turn_manager.direction.toggle_direction()),
            ),
            Rule::new(
                "from now on the count interval is in steps of 2 hours at a time",
                RuleEffect::on_moves(|moves, _| {
                    moves
                        .move_manager
                        .count_interval
                        .set_step_size(TimeInterval::TWOHOURS);
                }),
            ),
            Rule::new(
                "from now on the count interval is in steps of 30 minutes at a time",
                RuleEffect::on_moves(|moves, _| {
                    moves
                        .move_manager
                        .count_interval
                        .set_step_size(TimeInterval::THIRTYMINUTES);
                }),
            ),
            Rule::new(
                "everyone should hit in the middle with both hands. the latest player loses the round",
                RuleEffect::everyone_hits(HitType::Double),
            ),
            Rule::new(
                "everyone should hit in the middle with the palm up. the latest player loses the round",
                RuleEffect::everyone_hits(HitType::UpsideDown),
            ),
            Rule::new(
                "the winner of the previous match should do the next move",
                RuleEffect::on_moves(|moves, ctx| {
                    // a winner who left or is watching cannot move: the round just goes on
                    if let Some(winner) = ctx.previous_match_winner
                        && ctx.players.contains(&winner)
                    {
                        moves.turn_manager.set_next_player(winner);
                    }
                }),
            ),
            Rule::new(
                "the player with the highest/latest time seen on top of their currently visible revealed card stack should do the next move",
                RuleEffect::on_moves(|moves, ctx| {
                    // everyone tied for the highest time may move
                    if let Some(highest) = visible_tops(ctx).map(|(_, card)| card.time).max() {
                        moves.turn_manager.set_next_players(
                            visible_tops(ctx)
                                .filter(|(_, card)| card.time == highest)
                                .map(|(player, _)| player)
                                .collect(),
                        );
                    }
                }),
            ),
            Rule::new(
                "next player should say any valid time except the time they're supposed to count",
                RuleEffect::on_moves(anything_but_expected),
            ),
            Rule::new(
                "the players left and right of the current player should hit in the middle. the latest player loses the round",
                RuleEffect::hit(HitType::Single, |ctx| {
                    let index = ctx.current_player_index()? as isize;
                    let seats = ctx.players.len() as isize;
                    let seat =
                        |offset: isize| ctx.players[(index + offset).rem_euclid(seats) as usize];
                    Some(HashSet::from([seat(-1), seat(1)]))
                }),
            ),
            Rule::new(
                "from now on all players should say any valid time except the time they're supposed to count",
                RuleEffect::on_moves_for(RuleEffectDuration::RestOfRound, anything_but_expected),
            ),
        ];

        let cards = RuleCards {
            criteria: criteria_pool
                .iter()
                .map(|criteria| criteria.description.clone())
                .collect(),
            rules: rule_pool
                .iter()
                .map(|rule| rule.description.clone())
                .collect(),
        };
        criteria_pool.shuffle(rng);
        rule_pool.shuffle(rng);

        Self {
            game_rules,
            next_game_rule_id: 2,
            criteria_pool,
            rule_pool,
            cards,
        }
    }

    pub fn cards(&self) -> &RuleCards {
        &self.cards
    }

    /// which rule (if any) this move activates; two or more matching criteria cancel out
    pub fn activation(&self, game_ctx: &GameContext) -> Activation {
        let met: Vec<usize> = self
            .game_rules
            .iter()
            .filter(|(_, (criteria, _))| (criteria.handler)(game_ctx))
            .map(|(id, _)| *id)
            .collect();
        match met.as_slice() {
            [] => Activation::None,
            [id] => self
                .game_rules
                .get(id)
                .map_or(Activation::None, |(_, rule)| {
                    Activation::One(*id, rule.effect.clone())
                }),
            _ => Activation::Double(met),
        }
    }

    /// the English criteria and effect texts of an active rule
    pub fn describe(&self, id: &usize) -> Option<(String, String)> {
        self.game_rules.get(id).map(|(criteria, rule)| {
            (
                criteria.description.english.clone(),
                rule.description.english.clone(),
            )
        })
    }

    /// Effects a confused player might apply after this move, for bots (never the real outcome):
    /// - two or more criteria match (they cancel out), but someone notices only one of them;
    /// - one added rule matches, but someone mixes up which effect belongs to it (never the two
    ///   base rules: everyone knows those, so nobody takes another rule for one of them or the
    ///   other way round; missing one, like counting on after a time machine, is `Overlooked`);
    /// - someone misreads the card or the call (`misread`), and an added rule's criteria matches
    ///   the misreading.
    pub fn tempting_effects(
        &self,
        real: &GameContext,
        misread: &[GameContext],
    ) -> Vec<(MisbeliefKind, RuleEffect)> {
        let met = |ctx: &GameContext| -> Vec<usize> {
            self.game_rules
                .iter()
                .filter(|(_, (criteria, _))| (criteria.handler)(ctx))
                .map(|(id, _)| *id)
                .collect()
        };
        let effect = |id: &usize| self.game_rules.get(id).map(|(_, rule)| rule.effect.clone());
        let really = met(real);
        let mut tempting: Vec<(MisbeliefKind, RuleEffect)> = Vec::new();
        match really.as_slice() {
            [] => {}
            [only] if !is_base_rule(*only) => tempting.extend(
                self.game_rules
                    .iter()
                    .filter(|(id, _)| *id != only && !is_base_rule(**id))
                    .map(|(_, (_, rule))| (MisbeliefKind::MixedUp, rule.effect.clone())),
            ),
            [_] => {}
            several => tempting.extend(
                several
                    .iter()
                    .filter_map(effect)
                    .map(|e| (MisbeliefKind::DoubleRule, e)),
            ),
        }
        // a misreading may seem to trigger an added rule, never a base rule (everyone knows
        // those cards; they may miss a base rule, which is `Overlooked`, but not imagine one)
        for ctx in misread {
            if let [one] = met(ctx).as_slice()
                && !really.contains(one)
                && !is_base_rule(*one)
            {
                tempting.extend(effect(one).map(|e| (MisbeliefKind::Misread, e)));
            }
        }
        tempting
    }

    /// returns Err if either pool is exhausted (nothing is consumed in that case)
    pub fn add_rule(&mut self) -> Result<RuleInfo, RulePoolExhausted> {
        if self.criteria_pool.is_empty() || self.rule_pool.is_empty() {
            return Err(RulePoolExhausted);
        }
        let (Some(criteria), Some(rule)) = (self.criteria_pool.pop(), self.rule_pool.pop()) else {
            return Err(RulePoolExhausted);
        };
        Ok(self.activate(criteria, rule))
    }

    /// makes a new rule of the criteria and the effect with these (English) texts; returns Err if
    /// either is not in its pool (nothing is consumed in that case)
    pub fn add_chosen_rule(
        &mut self,
        criteria: &str,
        rule: &str,
    ) -> Result<RuleInfo, RuleCardUnavailable> {
        let criteria = self
            .criteria_pool
            .iter()
            .position(|c| c.description.english == criteria)
            .ok_or(RuleCardUnavailable)?;
        let rule = self
            .rule_pool
            .iter()
            .position(|r| r.description.english == rule)
            .ok_or(RuleCardUnavailable)?;
        let criteria = self.criteria_pool.remove(criteria);
        let rule = self.rule_pool.remove(rule);
        Ok(self.activate(criteria, rule))
    }

    /// replaces the added rules with these, in this order (the two default rules stay); returns Err
    /// if one of the cards does not exist or is asked for twice (nothing changes in that case)
    pub fn set_added_rules(&mut self, wanted: &[ChosenRule]) -> Result<(), RuleCardUnavailable> {
        let each_once = |cards: &[Description], texts: Vec<&str>| {
            texts.iter().enumerate().all(|(i, text)| {
                cards.iter().any(|card| card.english == *text) && !texts[..i].contains(text)
            })
        };
        let criteria = wanted.iter().map(|w| w.criteria.as_str()).collect();
        let effects = wanted.iter().map(|w| w.rule.as_str()).collect();
        if !each_once(&self.cards.criteria, criteria) || !each_once(&self.cards.rules, effects) {
            return Err(RuleCardUnavailable);
        }
        let old: Vec<usize> = self.game_rules.keys().copied().collect();
        for id in old {
            self.remove_rule(&id);
        }
        for ChosenRule { criteria, rule } in wanted {
            self.add_chosen_rule(criteria, rule)?;
        }
        Ok(())
    }

    fn activate(&mut self, criteria: Criteria, rule: Rule) -> RuleInfo {
        let (criteria_desc, rule_desc) = (criteria.description.clone(), rule.description.clone());
        let id = self.next_game_rule_id;
        self.next_game_rule_id += 1;
        self.game_rules.insert(id, (criteria, rule));
        RuleInfo {
            id,
            rule: rule_desc,
            criteria: criteria_desc,
        }
    }

    /// returns true if the rule was successfully removed
    ///
    /// will reinsert the criteria and rule to the pool
    pub fn remove_rule(&mut self, id: &usize) -> bool {
        // dont allow removing default rules
        if is_base_rule(*id) {
            return false;
        }
        if let Some((criteria, rule)) = self.game_rules.remove(id) {
            self.criteria_pool.insert(0, criteria);
            self.rule_pool.insert(0, rule);
            true
        } else {
            false
        }
    }

    /// every criteria and effect text a rule can have (the defaults' and the pools'), in order
    pub fn all_texts() -> Vec<String> {
        let manager = Self::new(&mut rand::rngs::StdRng::seed_from_u64(0));
        let criteria = manager
            .game_rules
            .values()
            .map(|(criteria, _)| criteria)
            .chain(&manager.criteria_pool)
            .map(|criteria| criteria.description.english.clone());
        let effects = manager
            .game_rules
            .values()
            .map(|(_, rule)| rule)
            .chain(&manager.rule_pool)
            .map(|rule| rule.description.english.clone());
        let mut texts: Vec<String> = criteria.chain(effects).collect();
        texts.sort();
        texts
    }

    pub fn n_active_rules(&self) -> usize {
        self.game_rules.len()
    }

    /// the rules on top of the base rules, in order
    pub fn added(&self) -> Vec<ChosenRule> {
        self.game_rules
            .iter()
            .filter(|(id, _)| !is_base_rule(**id))
            .map(|(_, (criteria, rule))| ChosenRule {
                criteria: criteria.description.english.clone(),
                rule: rule.description.english.clone(),
            })
            .collect()
    }

    pub fn active_rules_info(&self) -> Vec<RuleInfo> {
        self.game_rules
            .iter()
            .map(|(id, (crit, rule))| RuleInfo {
                id: *id,
                criteria: crit.description.clone(),
                rule: rule.description.clone(),
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// writes every rule text for the web client (run by `just gen`, like the ts-rs bindings),
    /// so its rule-card wording is checked against what the server can really send
    #[test]
    fn export_bindings_rule_texts() {
        let texts = RuleManager::all_texts();
        let lines: String = texts.iter().map(|text| format!("  {text:?},\n")).collect();
        let source = format!(
            "// Generated by server/src/rules.rs (export_bindings_rule_texts). Do not edit.\n\
             /** every criteria and effect text a rule can have */\n\
             export const RULE_TEXTS = [\n{lines}] as const;\n"
        );
        let dir = std::env::var("TS_RS_EXPORT_DIR").unwrap_or_else(|_| "bindings".into());
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join(dir)
            .join("ruleTexts.ts");
        std::fs::write(path, source).unwrap();
        assert!(texts.len() > 30);
    }

    const CHAOS: &str =
        "next player should say any valid time except the time they're supposed to count";
    const LASTING_CHAOS: &str = "from now on all players should say any valid time except the time they're supposed to count";

    /// what is allowed after 4 o'clock was said, once these effects have run (in this order)
    fn allowed_after_four(effects: &[&str]) -> Vec<ValidInputPlayerMoveType> {
        use crate::game::round::{ActionChain, RoundState, ValidInputPlayerMove};
        let manager = RuleManager::new(&mut rand::rngs::StdRng::seed_from_u64(0));
        let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
        let ctx = GameContext {
            players: &players,
            n_cards_in_pool: 0,
            previous_match_winner: None,
            previous_moves: &Vec::new(),
            revealed_card_stacks: &Default::default(),
        };
        let mut chain = RoundState::new(players[0], chrono::Utc::now()).action_chain;
        if let ActionChain::Moves { previous_moves, .. } = &mut chain {
            previous_moves.push(ValidInputPlayerMove {
                player: players[0],
                r#type: ValidInputPlayerMoveType::CountAndLayCard(Time::Four.into()),
            });
        }
        for text in effects {
            let ActionChain::Moves {
                previous_moves,
                turn_manager,
                move_manager,
            } = chain
            else {
                unreachable!()
            };
            let rule = manager
                .rule_pool
                .iter()
                .find(|rule| rule.description.english == *text)
                .unwrap();
            chain = (*rule.effect.handler)(
                ActionChainMoves {
                    previous_moves,
                    turn_manager,
                    move_manager,
                },
                &ctx,
            );
        }
        let ActionChain::Moves {
            previous_moves,
            move_manager,
            ..
        } = chain
        else {
            unreachable!()
        };
        move_manager.allowed_moves(previous_moves.iter().rev().map(|m| &m.r#type))
    }

    fn all_but(
        time: Time,
        say: fn(ValidCount) -> ValidInputPlayerMoveType,
    ) -> Vec<ValidInputPlayerMoveType> {
        let others = Time::ALL.into_iter().filter(|other| *other != time);
        others.map(|other| say(other.into())).collect()
    }

    #[test]
    fn chaos_turns_round_the_time_that_all_rules_together_ask_for() {
        use ValidInputPlayerMoveType::{Count, CountAndLayCard};
        for chaos in [CHAOS, LASTING_CHAOS] {
            let with = |rule| {
                let allowed = allowed_after_four(&[rule, chaos]);
                assert_eq!(
                    allowed,
                    allowed_after_four(&[chaos, rule]),
                    "in either order"
                );
                allowed
            };
            assert_eq!(
                allowed_after_four(&[chaos]),
                all_but(Time::Five, CountAndLayCard)
            );
            assert_eq!(
                with("next player should count 01:00"),
                all_but(Time::One, CountAndLayCard)
            );
            assert_eq!(
                with("next player should say what they were supposed to say plus 30 minutes"),
                all_but(Time::FiveThirty, CountAndLayCard)
            );
            // still without a card
            assert_eq!(
                with("next player should not reveal a card"),
                all_but(Time::Five, Count)
            );
            // there is no time in it to turn round
            assert_eq!(
                with("next player should say the name of this rule"),
                [CountAndLayCard(ValidCount::NameOfThisRule)]
            );
        }
    }

    #[test]
    fn two_chaos_rules_do_not_cancel_out() {
        assert_eq!(
            allowed_after_four(&[CHAOS, LASTING_CHAOS]),
            all_but(Time::Five, ValidInputPlayerMoveType::CountAndLayCard)
        );
    }

    /// nobody mixes up the base rules with another rule, either way round
    #[test]
    fn base_rules_are_never_mixed_up() {
        use crate::game::round::{Count, PlayerMove, RevealedStacks};
        let mut rng = rand::rngs::StdRng::seed_from_u64(3);
        let mut manager = RuleManager::new(&mut rng);
        while manager.add_rule().is_ok() {}
        let added = manager.n_active_rules() - 2;
        let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
        let mixed_up = |card: Card, count: Count| {
            let moves = vec![(players[0], PlayerMove::CountAndLayCard { card, count })];
            let stacks = RevealedStacks::from([(players[0], vec![card])]);
            let ctx = GameContext {
                players: &players,
                n_cards_in_pool: 0,
                previous_match_winner: None,
                previous_moves: &moves,
                revealed_card_stacks: &stacks,
            };
            let tempting = manager.tempting_effects(&ctx, &[]);
            let n = tempting
                .iter()
                .filter(|(kind, _)| *kind == MisbeliefKind::MixedUp)
                .count();
            (manager.activation(&ctx), n)
        };
        let (mut base, mut other) = (0, 0);
        for clock in [
            ClockType::Sun,
            ClockType::Hourglass,
            ClockType::Chinese,
            ClockType::Yellow,
            ClockType::Purple,
            ClockType::Watch,
            ClockType::Atomic,
            ClockType::TimeMachine,
        ] {
            for time in Time::ALL {
                for count in [Count::from(time), Count::Thirteen] {
                    match mixed_up(Card { clock, time }, count) {
                        // a base rule alone: nothing to mix it up with
                        (Activation::One(id, _), n) if is_base_rule(id) => {
                            assert_eq!(n, 0);
                            base += 1;
                        }
                        // an added rule alone: the other added rules, never a base rule's effect
                        (Activation::One(_, _), n) => {
                            assert_eq!(n, added - 1);
                            other += 1;
                        }
                        _ => {}
                    }
                }
            }
        }
        assert!(base > 0 && other > 0, "both cases came up");
    }

    /// a misread card never seems to trigger a base rule (the bots' count reversals "for no
    /// reason" came from an atomic clock read as the time machine)
    #[test]
    fn misreadings_never_trigger_a_base_rule() {
        use crate::game::round::{Count, PlayerMove, RevealedStacks};
        let manager = RuleManager::new(&mut rand::rngs::StdRng::seed_from_u64(4));
        let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
        let table = |card: Card| {
            (
                vec![(
                    players[0],
                    PlayerMove::CountAndLayCard {
                        card,
                        count: Count::Thirteen,
                    },
                )],
                RevealedStacks::from([(players[0], vec![card])]),
            )
        };
        fn ctx<'a>(
            players: &'a Vec<PlayerId>,
            (moves, stacks): &'a (Vec<(PlayerId, PlayerMove)>, RevealedStacks),
        ) -> GameContext<'a> {
            GameContext {
                players,
                n_cards_in_pool: 0,
                previous_match_winner: None,
                previous_moves: moves,
                revealed_card_stacks: stacks,
            }
        }
        let atomic = table(Card {
            clock: ClockType::Atomic,
            time: Time::Two,
        });
        // as if the atomic clock had been read as the time machine (base rule 1)
        let time_machine = table(Card {
            clock: ClockType::TimeMachine,
            time: Time::Two,
        });
        let tempting =
            manager.tempting_effects(&ctx(&players, &atomic), &[ctx(&players, &time_machine)]);
        assert!(tempting.is_empty());
    }

    /// "the next player says the time on the card revealed last": the newest card, not the first
    #[test]
    fn the_latest_revealed_card_is_the_newest() {
        use crate::game::{
            r#match::MatchState,
            round::{Count, Expectation, PlayerMove, RevealedStacks, RoundState},
        };
        let mut rng = rand::rngs::StdRng::seed_from_u64(1);
        let manager = RuleManager::new(&mut rng);
        let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
        let state = MatchState::new(players.clone(), Some(3), &mut rng).unwrap();
        let rule = manager
            .rule_pool
            .iter()
            .find(|rule| rule.description.english.contains("latest revealed card"))
            .unwrap();
        let first = Card {
            clock: ClockType::Sun,
            time: Time::Three,
        };
        let newest = Card {
            clock: ClockType::Watch,
            time: Time::Eight,
        };
        let moves = vec![
            (players[0], PlayerMove::LayCard(first)),
            (
                players[1],
                PlayerMove::CountAndLayCard {
                    card: newest,
                    count: Count::Two,
                },
            ),
        ];
        let stacks = RevealedStacks::from([(players[0], vec![first]), (players[1], vec![newest])]);
        let ctx = GameContext {
            players: &players,
            n_cards_in_pool: 0,
            previous_match_winner: None,
            previous_moves: &moves,
            revealed_card_stacks: &stacks,
        };
        let ActionChain::Moves {
            previous_moves,
            turn_manager,
            move_manager,
        } = RoundState::new(players[0], chrono::Utc::now()).action_chain
        else {
            unreachable!()
        };
        let chain = (*rule.effect.handler)(
            ActionChainMoves {
                previous_moves,
                turn_manager,
                move_manager,
            },
            &ctx,
        );
        let Expectation::Move { moves, .. } = chain.expectation(&state.players) else {
            panic!("a move is expected");
        };
        assert_eq!(
            moves,
            vec![ValidInputPlayerMoveType::CountAndLayCard(ValidCount::Time(
                Time::Eight
            ))]
        );
    }

    /// "the winner of the previous match goes next": not if they left or are watching
    #[test]
    fn a_winner_who_is_not_playing_does_not_go_next() {
        use crate::game::{
            r#match::MatchState,
            round::{Expectation, RevealedStacks, RoundState},
        };
        let mut rng = rand::rngs::StdRng::seed_from_u64(1);
        let manager = RuleManager::new(&mut rng);
        let players: Vec<PlayerId> = (0..3).map(PlayerId::from).collect();
        let state = MatchState::new(players.clone(), Some(3), &mut rng).unwrap();
        let rule = manager
            .rule_pool
            .iter()
            .find(|rule| rule.description.english.contains("winner of the previous"))
            .unwrap();
        let next_with_winner = |winner: usize| {
            let ActionChain::Moves {
                previous_moves,
                turn_manager,
                move_manager,
            } = RoundState::new(players[0], chrono::Utc::now()).action_chain
            else {
                unreachable!()
            };
            let ctx = GameContext {
                players: &players,
                n_cards_in_pool: 0,
                previous_match_winner: Some(PlayerId::from(winner)),
                previous_moves: &Vec::new(),
                revealed_card_stacks: &RevealedStacks::new(),
            };
            let moves = ActionChainMoves {
                previous_moves,
                turn_manager,
                move_manager,
            };
            match (*rule.effect.handler)(moves, &ctx).expectation(&state.players) {
                Expectation::Move { players, .. } => players,
                _ => panic!("a move is expected"),
            }
        };
        assert_eq!(next_with_winner(2), [players[2]]);
        // not in this match: the plain turn order goes on
        assert_eq!(next_with_winner(9), [players[0]]);
    }
}
