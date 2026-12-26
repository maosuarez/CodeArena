# Domain Context — Code Arena

A programming competition platform for university teams.
Problems are platform-hosted (statement + hidden test cases)
and evaluated automatically via Judge0.

## Key Entities

| Entity | MongoDB Collection | Notes |
|---|---|---|
| User | `users` | Has `teamCode` linking to a team |
| TeamCode | `teams` | Unique `code`, members and seats. Reusable across competitions; holds no score |
| Participation | `participations` | One per (`competitionId`, `teamCode`): `points` and `submissions[]` earned in that competition. Missing document = 0 points |
| Competition | `competition` | Contains `teams[]` (codes), `problems[]`, `scoring`, `podium[]` (if maze mode enabled) |
| Problem | Embedded in Competition | `difficulty: easy/medium/hard`, `statement`, `testCases[]` (`testcases` collection), `hidden_instructions` (anti-AI) |
| Submission | Embedded in Participation | `status` always `"AC"`, `time` in seconds from competition start |
| Attempt | `attempts` | One per evaluation: `verdict` (`judging` while in progress) and whether it `penalized` |
| Problem open | `problem_opens` | First time each user opened a problem. Gives the submission its `solveTime` (seconds from opening to solving, by whoever solved it): informative, never affects points or order |
| Solve order | `solve_order` | Per competition and problem, `teams[]` in the order they solved it |
| Competition test cases | `competition_testcases` | Copy taken when the competition is created or edited; changing or deleting the bank problem does not affect it |
| MazeConfig | `maze_configs` | `nodes[]`, `doors[]`, `startNodeId`, `goalNodeId` |
| MazeProgress | `maze_progress` | `currentNodeId`, `unlockedDoors[]`, `spentPoints`, `earnedPoints` per team |

## Main Flows

### Problems (Classic Flow)

1. Admin creates a competition (`POST /competition/create`) with problems and per-difficulty scoring.
2. A user creates or joins a team (`/teams`).
3. The team registers for the competition (`POST /competition/join`).
4. During the competition, any team member submits a solution (`POST /competition/submission/{competitionId}/{problemId}`).
   - Backend calculates the points (see [Scoring](#scoring)).
   - Atomically adds the points and the submission to the team's `participations` document for that competition; a problem scores once per team and competition.
   - Records the submission in `participations.submissions[]` with `time` = seconds since `competition.date`.
5. The leaderboard is queried in real-time (`GET /ranking/{competitionId}`).

### Maze/Labyrinth (Optional Game Mode)

1. Admin creates a maze configuration (`POST /maze/{competitionId}`) with nodes (graph positions) and doors (bidirectional edges, each with a point cost). The editor generates it from a size and a difficulty (`frontend/src/lib/maze-generator.ts`), pricing doors from the guaranteed points. Replacing a maze sends teams standing on removed nodes or doors back to the start with their points refunded.
2. Registered teams see the maze in the "Maze" tab with their starting position (`startNodeId`).
3. A team spends points earned from problems to unlock doors and move between nodes (`POST /maze/{competitionId}/unlock`).
   - Each door is bidirectional: can be crossed from either of its two nodes.
   - Backend validates atomically: adjacency, door not already unlocked, sufficient points.
   - Team's `maze_progress` updates: `currentNodeId`, `spentPoints += door.cost`, `unlockedDoors[]`.
4. **Win Condition**: When a team reaches `goalNodeId`, they enter the podium automatically (no need to solve all problems).
   - Podium capacity: min(3, number of registered teams).
   - Only the first 3 teams to reach the goal enter the podium.
5. **Game Over**: When the podium is full, `competition.status` changes to `"completed"` and no more doors can be unlocked. Exception: if it fills while the ranking is frozen, arrivals stay secret and play continues until the end time (see [Frozen ranking](#frozen-ranking)).
   - The winning team is the first to reach the goal (`podium[0]`).
6. **Celebration**: each member of a team that reaches the goal sees it once per browser (`goal-seen:` in `localStorage`). The client deduces the arrival from the visited rooms, not from the `team_finished` event, which can be lost and is never sent while frozen. If the arrival ends the competition, only the podium is shown.

## Business Rules

- **Submissions**: Code is validated against problem test cases via Judge0 (see "Submission Validation" below).
- **Scoring**: see [Scoring](#scoring).
- **Leaderboard**: `ORDER BY points DESC, totalTime ASC`. `totalTime` = time of team's last submission.
- **Teams**: `maxMembers` defined per team. A team can participate in multiple competitions; each one starts at 0 points and may reuse bank problems.
- **Auth**: JWT 120-min expiry stored in `localStorage`. User's `teamCode` included in token and `/auth/verify` response.
- **Private Competition**: `GET /competition/private/{id}` returns competition data + authenticated user's team data in a single call.

### Scoring

Each difficulty has a base value (`competition.scoring`). Without a `scoringPolicy`, solving a problem is worth its base. With one (`services/scoring.py`):

```
share  = max(orderFloor, 100 - orderStep × teams that solved it before)   # %
points = max(base × minShare, base × share - failPenalty × failures)      # rounded
```

Defaults: `orderStep` 5, `orderFloor` 50, `minShare` 30, `failPenalty` 10 % of an easy problem.

- A failure counts for the whole team, only if the problem is solved later. Compilation errors, judge outages and failing the first test case (the example) do not count; time limit exceeded does.
- Points are fixed when the problem is solved: later solves by rivals never lower them.
- The policy cannot change once a problem has been solved.

### Closing

A competition ends at its end time, when an admin closes it, or when the maze podium fills. Submissions being evaluated at that moment still count, so the podium waits for them (`resultsPending`). Teams with 0 points never enter the podium. Extending the end time reopens the competition and clears the podium.

### Podium

`GET /ranking/{id}` and `GET /competition/private/{id}` add `avatar`, `color`, `points` and `byMaze` (reached the goal, instead of placing by points) to each podium place. They are computed on read (`services/podium.py`), after hiding what is frozen. The private view also returns the caller's `finalPlace` once results are public.

The ranking and competition pages present the podium full screen, third to first, only to those who had the page open when the result became known. Everyone else finds it above the table and can replay it.

### Frozen ranking

During the last `freezeMinutes` (30 by default; 0 disables it) the public ranking shows the state at the cutoff. Each team still sees its own points, not its position. Rivals appear in the maze where they were at the cutoff, and events go only to the team's own channel (`refresh`), never to the competition channel.

The results stay hidden after the end until an admin reveals them (`POST /competition/{id}/reveal`). Admins can see the live ranking at `GET /ranking/{id}/real`. If the competition ends before the cutoff, results are public right away.

### Team roster

Members cannot join, leave or switch teams while their team is in an active competition; an admin can (`PUT /users/admin/{id}/team`). A team must fit in `maxTeamSize` to register, and cannot register in a finished competition. Admin accounts never play: they cannot create or join teams, nor register one.

### Submission Validation

The platform supports two code validation modes (determined by environment variables):

1. **Judge0 Mode** (when `JUDGE0_API_KEY` is set):
   - Source code is executed against hidden test cases stored in the `testcases` collection.
   - Time limits (`time_limit`) and memory limits (`memory_limit`) from the problem are enforced.
   - Submission is accepted as `"AC"` only if all test cases pass.
   - Client sends `source_code` and `language_id`.

2. **Fallback Mode** (when `VALIDATION_CODE` is set, but NOT `JUDGE0_API_KEY`):
   - Simplified validation: client sends a secret code (`validation_code`) that must match exactly `VALIDATION_CODE` on the server.
   - Useful for development environments, demos, or when Judge0 integration is unavailable.
   - Does not execute or validate user code.

In both modes, if validation passes, the submission is recorded as `"AC"` and points are awarded to the team. **Submissions cannot be changed afterward**.

### Maze

- Doors are **bidirectional**: can be traversed from either of their two nodes (`from_node` or `to_node`).
- Door cost is **fixed** and deducted from team's `spentPoints` when unlocked.
- `availablePoints` = `earnedPoints - spentPoints`. Teams can only spend points earned in that same competition.
- A team with no unlocked doors has no `maze_progress` document until attempting to unlock the first door (lazy initialization).
- The maze **is playable only while the competition is active** (`status = "active"`); if competition ends (`status = "completed"`), no more doors can be unlocked.
- A team **cannot appear twice on the podium**: if they already reached the goal, subsequent maze iterations do not count them again.

### Phones

Participants cannot open a problem from a phone (`usePhone`: coarse primary pointer and a screen whose short side is under 600 px); everything else works, including the maze. This is a frontend guard, not a security rule: the API does not check the device. Tablets, touch laptops, narrow desktop windows and admins are not limited. Nothing is recorded when a phone tries, so the solve time starts on the computer.

## Visibility

- **Team codes are invitations**: whoever knows a `teamCode` can join that team. Only its members and admins receive it. Everything other teams can see (competitions, ranking, maze state, MQTT events and topics) carries `teamId`, an opaque id derived from the code (`services/public_view.py`).
- **Statements**: `/competition/all` and `/competition/{id}` never return `statement` or `hidden_instructions`. `/competition/private/{id}` returns them only once the competition has started, and only to registered teams and admins.

## Real-time Events (MQTT)

Real-time communication uses **MQTT** with WebSockets as transport. The server publishes events on two distinct channels. Teams are identified by `teamId`, never by `teamCode` (see [Visibility](#visibility)):

### Competition Channel

**Topic**: `{MQTT_TOPIC_PREFIX}/ranking/{competitionId}` (e.g. `code-arena/ranking/comp-123`)

Events affecting **all teams** in the competition:

- `new_submission`: A team solved a problem.
  ```json
  {
    "event": "new_submission",
    "data": {
      "teamId": "9f2c…",
      "problem": "prob-id",
      "points": 100,
      "member": "username",
      "time": 234
    }
  }
  ```

- `door_unlocked`: A team unlocked a maze door.
  ```json
  {
    "event": "door_unlocked",
    "data": {
      "teamId": "9f2c…",
      "doorId": "door-1",
      "newNode": "node-5",
      "cost": 50
    }
  }
  ```

- `team_finished`: A team reached the goal and earned a podium place (game continues until podium is full).
  ```json
  {
    "event": "team_finished",
    "data": {
      "teamId": "9f2c…",
      "teamName": "Python Masters",
      "position": 2,
      "podiumTarget": 3
    }
  }
  ```

- `game_over`: The podium is full (top 3 in maze); game ended for all.
  ```json
  {
    "event": "game_over",
    "data": {
      "teamId": "winning-team",
      "teamName": "Winners",
      "podium": [
        {"teamId": "t1", "teamName": "Gold Team"},
        {"teamId": "t2", "teamName": "Silver Team"},
        {"teamId": "t3", "teamName": "Bronze Team"}
      ],
      "goalNodeId": "goal"
    }
  }
  ```

- `team_moved`: A team moved through doors it had already opened.
- `competition_ended`: The competition ended by time or was closed by an admin.
- `results_revealed`: An admin revealed the results of a frozen competition.

- `cheer`: A team member sent an encouraging message (visible to all).
  ```json
  {
    "event": "cheer",
    "data": {
      "teamId": "9f2c…",
      "member": "username",
      "message": "Go team!"
    }
  }
  ```

### Team Channel

**Topic**: `{MQTT_TOPIC_PREFIX}/team/{teamId}` (e.g. `code-arena/team/9f2c…`)

Events affecting **only members of a specific team**, independent of any competition:

- `team_joined_competition`: Team registered for a competition (confirms successful registration).
  ```json
  {
    "event": "team_joined_competition",
    "data": {
      "competitionId": "comp-123",
      "teamId": "9f2c…"
    }
  }
  ```

- `refresh`: Something changed for this team while the ranking is frozen; carries only `competitionId`. The client reloads its own data.
- `team_disbanded`: The team was deleted.

### Frontend Consumption

Events only speed things up: the ranking and competition pages also poll every 10 seconds while visible (`usePolling`), so a lost event or a broker outage delays an update, never loses it.


- `useCompetitionSocket(competitionId, onMessage)`: Subscribe to competition channel.
- `useTeamSocket(teamId, onMessage)`: Subscribe to team channel.

Both hooks handle automatic reconnection (10-second delay) and detect fatal auth errors (no retry on credential errors).

## External Integrations

- **MongoDB**: Async Motor client. Locally runs as Docker container (`mongo:7`). In production, can point to any external instance via `MONGO_URL`.
- **MQTT**: MQTT broker for real-time events (e.g. Mosquitto or managed cloud service). Environment variables: `MQTT_HOST`, `MQTT_WS_PORT`, `MQTT_WS_PATH`, `MQTT_USERNAME`, `MQTT_PASSWORD`, `MQTT_TOPIC_PREFIX`.
- **Judge0**: Code execution API (only if `JUDGE0_API_KEY` is set). Falls back to fallback mode if unavailable.
- **Vercel**: Backend and frontend deployment (single `vercel.json` at root defines both services; automatic deployment on push to `main`).
- **MongoDB Atlas**: Production database (free M0 tier available).
