# Automatic Timetable Generator

SEL-311 Software Construction Lab, Bahria University Karachi. A web application that helps one university
department prepare, check, revise and publish its weekly timetable.

**Stack (as in the proposal):** MongoDB, Express.js, React.js, Node.js (MERN) + Socket.IO, Docker, GitHub Actions.

## Run it

### Option 1 - Docker (everything in one command)
```bash
docker compose up --build
# open http://localhost:8080
```
First sign-in: `coordinator@bahria.edu.pk` / `ChangeMe123!` (change via `COORDINATOR_EMAIL`, `COORDINATOR_PASSWORD`, `JWT_SECRET` env vars).
Load the demo department (3 sections, 6 teachers, 8 courses, 6 rooms and demo logins):
```bash
docker compose exec server node src/seed.js
```
Warning: the seed script wipes the database first.

### Option 2 - local development
```bash
# terminal 1 (needs MongoDB on localhost:27017)
cd server && cp .env.example .env && npm install && npm run seed && npm run dev
# terminal 2
cd client && npm install && npm run dev      # http://localhost:5173
```

### Demo accounts (after `seed`)
| Role | Login | Password |
|---|---|---|
| Coordinator | coordinator@bahria.edu.pk | ChangeMe123! |
| Teacher | ayesha.khan@bahria.edu.pk (also nauman@, wajiha.arif@, imran.siddiqui@, sana.rizvi@, bilal.ahmed@) | password123 |
| Student | student.bse-5a@bahria.edu.pk (also 5b, 5c) | password123 |

## Scheduling rules
**Weekly hours from credit hours:** theory 3 cr = 3 h, 2 cr = 2 h, 1 cr = 1 h (one 1-hour session per credit hour, each on a
different day). A lab course is **one 3-hour consecutive session per week** in a lab room.

**Hard constraints** (checked by the generator, by every manual edit, and again before publishing):
- a teacher, a section or a room is never in two places at once
- room type (Lecture / Lab) matches and room capacity >= section size
- **teacher weekly day off**: set on the teacher; no class is ever placed on that day
- teacher unavailable periods; section off days; breaks are never used
- a lab needs 3 consecutive teaching periods (never split by a break)
- same theory course at most once per day for a section
- daily hour limits for teachers and sections (Time setup page)
- a complete timetable contains every required session; incomplete drafts list what is missing

**Algorithm:** constraint-based backtracking (`server/src/scheduling/generator.js`) with most-constrained-first ordering,
forward checking, symmetry breaking, randomised restarts and a step/time limit. If the limit is reached the result says
so and never claims that no timetable exists. Soft preferences (balanced days, fewer gaps, smallest fitting room) only
order the search. Known input problems (teacher overloaded, no big-enough lab, too few open days...) are reported
before generating (`scheduling/preflight.js`).

## Features by proposal requirement
| Requirement | Where |
|---|---|
| BR-01 central data: teachers, courses, sections, rooms, periods, breaks, availability, assignments | Teachers, Courses, Sections, Rooms, Assignments, Time setup pages |
| BR-02 role-based access (JWT) | coordinator / teacher / student accounts, Users page |
| BR-03 to BR-06 conflict-free, room, availability/break, lab continuity | `scheduling/validator.js`, `generator.js` |
| BR-07, BR-08 completeness and honest outcome | Generate page, "unallocated sessions" with reasons |
| BR-09 controlled manual revision | Timetable page: server lists *valid* positions; every move is re-validated; lock sessions |
| BR-10 views by section, teacher, room | Timetable page |
| BR-11 publication and history | only complete, conflict-free drafts publish; older published versions are archived; Compare page |
| BR-12 export and notifications | Print, PDF, CSV; Socket.IO notice to connected teachers and students |

Carried over from the earlier Smart Timetable Allocator: per-section generation that respects other sections, section off
days, versioned timetables with compare, dashboard with 7-day activity, PDF export, room-type/lab rules.

## Project layout
```
server/src/scheduling/   core rules, generator, validator, preflight (pure JavaScript, unit-tested)
server/src/models        Mongoose models        server/src/routes   REST API
server/src/realtime.js   Socket.IO              server/test         unit + API tests
client/src               React app (pages, timetable grid, PDF/CSV export)
.github/workflows/ci.yml tests + build + docker build on every push
```

## Tests
```bash
cd server && npm test                                   # unit tests; API test is skipped without MongoDB
MONGO_URI=mongodb://127.0.0.1:27017/ttest npm test      # also runs the full API + Socket.IO test
```
CI runs both against a MongoDB service container.
