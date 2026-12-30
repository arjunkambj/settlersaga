# SetterSaga bug sweep

The biggest risks were deleting an occupied room, applying an old command to a rematch, and leaving a game running after nobody could score.

## Rooms and reconnects

1. Cleanup could delete an occupied game based on its age. It now checks recent moves, chat and player activity.
2. Players could rejoin a room midway through deletion. Cleanup now closes the room and stops play first.
3. Cleanup could exceed its deletion limit on seats and connection records. Each batch now counts these records before continuing.
4. Delayed moves, pauses, departures and removals could affect another game under the same code. The server checks which game the player was viewing.
5. A queued lobby action could affect a later rematch lobby. Each new lobby gets a distinct identifier, even before a game starts.
6. A delayed kick targeting a bot seat could remove a newly joined person. The new occupant now gets a fresh seat ID.
7. Players who disconnected before their first check-in never appeared away. The absence clock now starts when the seat is created.
8. A new host with no check-in could lose control immediately in an old room. The server now uses the age of the host’s seat.
9. Players could be stuck on pause after the host disconnected. The controls now reflect the server’s existing rule for an absent host.
10. Replacing a player with a bot could restart the shared discard timer. The deadline now survives a takeover and a pause.
11. A bot’s short delay could appear as the time left for a human. The clock now shows the applicable turn or discard time.
12. Disconnected tabs kept queuing presence updates. They now resume check-ins on reconnect.
13. A settings save could shuffle seat colors. Seats now stay put unless the table size changes.
14. New arrivals could outgrow the host’s unsaved map. The lobby now fits the draft to the people seated.
15. Renaming a player could miss the current lobby after 50 newer seats. The current room is now included.
16. The results screen could give the last person an incorrect leave warning. It now counts current human seats.

## Rules and bots

17. Some 13-point games ran forever. At turn end, the game declares a draw only if nobody has reached the target, the deck is empty, no one holds a knight and no player has both a piece and a legal place to build it. A temporary shortage of resources never triggers a draw.
18. Games for five to eight players failed when the map was omitted. The engine now chooses a compatible map.
19. Invalid map names caused a lookup error. The engine now rejects them as invalid settings.
20. A game could start with an empty player ID and then fail to save. Creation now rejects empty IDs.
21. The order of a previous board load could change tile order and road endpoints. The engine now sorts the coordinates before building the board.
22. An invalid Year of Plenty request could reveal hidden bank shortages. The engine checks permission to play the card first.
23. Trade offers and bot counters could request more copies of a resource than exist. Offers and counters now account for the cards that the requesting player already holds.
24. Players with empty hands could start trades they could never send. They can still decline incoming offers.
25. A different player’s simultaneous reply could block a trade confirmation or cancellation. The server now allows unrelated replies and rejects incomplete or outdated move histories.
26. Bots could spend their last settlement supplies on a road. They now save those cards unless the road earns Longest Road.

## Accounts and controls

27. Missing sign-in settings crashed startup. The app now shows setup instructions, and local previews can open without credentials.
28. Private room requests could run before sign-in finished. They now wait for the game server to confirm the account.
29. A slow account lookup could replace a new guest. The new guest now takes precedence.
30. Guest or restricted sign-out could leave the browser session behind. Sign-out now checks the current browser account first.
31. Canceling Google sign-in could leave both buttons disabled. They now unlock when the sign-in attempt finishes.
32. Blocked browser storage could crash the game. The player can now continue without saving local preferences.
33. Pasting a long code could silently join a different room. The form now requires exactly six letters or digits after removing separators.
34. A failed invite could leave the join screen stuck or erase the prior game shortcut. The app now reports the failure and preserves unrelated rooms.
35. The Back button could reopen a room after leaving. Leaving now replaces the room entry in browser history.
36. Long names and initials could break emoji, and bot names could collide under different language settings. The name checks now preserve whole characters and compare consistently.
37. Robber markers and click targets could be misaligned. They now share the same board position.
38. A hovering pointer could hide the keyboard selection. Keyboard navigation now highlights the selected move, restores focus for consecutive placements and leaves chat and dialogs alone.
39. An interrupted drag could block zoom. Lost pointers now end the gesture.
40. Old discard choices and card dialogs could carry into another turn. The controls now reset when the choice expires.
41. The trade editor could cover a build or reopen when a hand refilled. It now closes when building starts or trading becomes unavailable.
42. The trade panel could show the original deal after a counteroffer or keep waiting after replies arrived. It now shows the actual terms and available actions.
43. Long groups of moves could hide the newest log entry. The log now scrolls to the latest move when following play.
44. Muting left sound effects playing or queued. Both now stop.
45. Paused, disconnected or finished games could still signal a turn. Reminders and tab alerts now follow the current game state.

## Build and tools

46. The Apple silicon desktop build could report success after macOS stopped the bundled build tool. A package patch runs the same version’s TypeScript source with Bun and reports interrupted builds as failures.
47. Invalid web addresses could leave the desktop shell waiting indefinitely. The build now rejects malformed addresses.
48. The art command could change an explicit file extension or overwrite a file created while it waited for a response. It now preserves the requested path and requires explicit permission to overwrite.
49. The art command accepted zero-sized GIFs and could omit a model name such as `constructor`. It now validates dimensions and looks up only defined model aliases.
50. The art command could report success for an incomplete response or save unexpected extra files. It now limits writes to requested paths and reports a mismatched count as a failure.

## Follow-up review

51. A missing host could leave a lobby stuck. After 60 seconds without a check-in, a seated player can take over. The original host keeps their seat. The server rejects early and competing claims.
52. The Convex lint plugin used an incompatible TypeScript version. It now has its own compatible compiler. The app still uses TypeScript 7.
53. Hexclave used an icon package that lacked React 19 support. It now uses the same compatible version as its UI library.
54. A queued departure could eject a player who had already rejoined the same lobby. The server checks the original seat as well as the lobby.
55. Queued chat and check-ins could arrive in a later game. The server now checks which session sent them.
56. Another host tab could change settings between saving and starting a game. Start now applies the selected settings and seats in one operation.
57. Bot trade replies could hide a human countdown. The clock follows the human deadline, including the discard deadline in older games.
58. A token refresh could switch accounts while still showing the original player. The app now checks that the token matches that player.
59. A delayed leave or removal could send a player home after they had entered another room. It no longer redirects them out of the new room.
60. A failed sign-in refresh could leave a returning player disconnected. The connection error screen now reloads when the browser comes online.
61. Closing a pending trade or counter could lose the draft and hide an error. The controls now wait for the reply.
62. A sent offer could cover the board during placement. Players now finish or cancel the trade before building.
63. A player waiting on someone else's discard could hear a turn reminder. Reminders now check who needs to act.
64. The Friendly Robber guide promised that protected tiles could never be blocked. It now explains the fallback when there is no safe tile.
65. An output path ending in a slash could write artwork under the wrong name. The command rejects directory paths.
66. Link previews said a host could invite up to eight friends. The eight-player limit includes the host. The site and app description now give the total player count.

## Verification

- The frozen dependency install, lint, formatting, type checks, web build and macOS development build passed. The desktop build produced an app bundle. A release build without a web address stopped as intended.
- In the first pass, all 72 ten-point bot matches finished. Replaying the 108 thirteen-point matches produced 104 wins and four draws. All 108 final saves and 648 player views passed validation after reloading. In the second pass, the easy bot in `island15` traded for sheep and built a settlement on turn 347.
- Aside loaded all 22 previews at 1366 × 810 and 390 × 844 without horizontal overflow or browser errors. Manual checks covered keyboard placement, invite validation, pausing and switching from trade to construction.
- The art command was checked in dry-run mode. No paid image requests were made.
- A fresh install with strict peer checks succeeded. `pnpm peers check` reported no issues.
- In a local Convex lobby with three players, an early takeover failed. A claim after 65 seconds succeeded, and two competing claims failed. The new host started with a bot, paused and resumed. The original host kept their seat. A stale leave, chat message and check-in were rejected.
- Aside showed the takeover and start controls on desktop and phone. The counter-offer editor opened without horizontal overflow on the phone.

## Limits

The local browser used previews. The local Convex checks used three simulated player identities. Live Google sign-in and a network outage between real players were not exercised. Tabs opened before the session ID change need a refresh.
