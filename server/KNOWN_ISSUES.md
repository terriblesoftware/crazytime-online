Critical — remote panic via legit WS traffic:
- src/session.rs:66 active_sessions.get().unwrap() — reconnect race: SessionConnected + ClientMessage use different UnboundedSender clones, order not guaranteed. Rapid reconnect + immediate send → None → coordinator task panics, kills whole server.
- src/lobby.rs:145 get_player_id().unwrap() — HostLobby/JoinLobby: SessionConnected sent via lobby_tx.clone() inside lobby_task vs forwarded LobbyMessage via coordinator's clone. Host creates lobby then instantly Leave/Fetch/Start* → message processed before player inserted → panic, kills lobby task.
- src/lobby.rs:511 player_tx.get().unwrap() in send_to_player — any request then immediate disconnect: SessionOffline removes tx, LobbyMessage still processed → None → lobby panic. Affects all Start*, Fetch, error replies.
- src/game/round.rs:220 get_index().unwrap() — TurnManager::get_expected_players: previous_player from previous_moves may have left (MatchPlayers::remove_player compacts Vec). Leave mid-round (explicit LeaveLobby or 15s Disconnected timeout) then next PerformAction → None → lobby panic. players_that_left code at :212-218 is dead (computes slice, discards).
- src/game/round.rs:227 .get().unwrap() + div-by-zero if n_players==0 — same leave path; currently guarded only because handle_player_left cancels <3, fragile.
Fragile unwraps that are safe today but break on trivial input/extension:
- src/rules.rs:511 .unwrap() highest time — panics if revealed_card_stacks empty. Safe only because first valid move must be CountAndLayCard; any future Count-only first-move rule → panic.
- src/rules.rs:472,680,717 try_from().unwrap() — safe only because invalid Counts (Zero,Thirteen..Nineteen) always force ReportError which suppresses effects (src/game.rs:301-302). Any refactor enabling effects after errors → client-sent Count(13) panics.
- src/game/match.rs:92, src/game/round.rs:284 errors.last().unwrap(), :352 first().unwrap() — safe by bail_error! invariant, no empty constructor today.
- src/main.rs:167 panic!("impossible!"), src/session.rs:118 same — currently unreachable, should be break/log, not panic.
- src/lobby.rs:250,252 round_termination.unwrap().get_loser().unwrap(), :268 choose().unwrap(), :627 nth(0).unwrap() — safe given match-cancel <3 invariant.
Logic bugs:
- SetSettings unvalidated (src/lobby.rs:319): max_players never enforced on JoinLobby, n_cards_per_player huge → StartMatch always fails, action_timeout_rate: 0 → spin timeout tasks, negative expected_error_reaction_time disables reaction window (round.rs:352).
- StartRound (lobby.rs:246-271) / rules previous_match_winner (rules.rs:851) / highest_time (:881): loser/winner may have left → new round starting player / next player is absent → round deadlocks (timeout handler is TODO no-op game.rs:383).
- revealed_card_stacks never cleared on leave (game.rs:433-448), so left players still picked for rules + counted at round_terminated.
- Stale timers: move_timeout_task, auto_start_match/round (game.rs:271,286,361) carry no round/match ID; old round timer fires into new round once ActionTimeout implemented.
- remove_by_session_id last-player path returns NoPlayersLeft without broadcast (lobby.rs:619); last client gets no LeftLobby.
- KickPlayer silently no-op, AddNewRule exhaustion silently ignored, no feedback.
