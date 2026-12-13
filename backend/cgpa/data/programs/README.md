# Degree program curricula

One JSON file per NSU undergraduate program. `manage.py seed_curriculum` reads
every `*.json` file in this folder (or a single file with `--file`) and writes
it into the `DegreeProgram`, `ProgramRequirement` and `CurriculumCourse` tables.

The file is the source of truth for that program: requirements and curriculum
entries that are not in the JSON are deleted on the next run. Re-running the
command is safe.

## Order of operations

```sh
python3 manage.py seed_cgpa          # grading scale + course catalog
python3 manage.py seed_curriculum    # degree programs + curricula
```

`seed_curriculum` only references course **codes**. Codes missing from the
catalog are created automatically (title = the code unless the row carries a
`title`, 3 credits unless it carries `credits`), so a full curriculum does not
need the catalog seeded first.

## Schema

```json
{
  "source_url": "https://www.northsouth.edu/...",
  "verified": false,
  "notes": "free-text provenance note (optional)",
  "program": {
    "code": "BSCSE",
    "name": "B.Sc. in Computer Science and Engineering",
    "degree_type": "bsc",
    "department": "Department of Electrical & Computer Engineering (ECE)",
    "total_credits": 130,
    "catalog_year": "2024",
    "id_prefix": "42"
  },
  "requirements": [
    { "name": "Core Courses", "kind": "core", "required_credits": 62, "sort_order": 1 }
  ],
  "courses": [
    { "code": "CSE115", "requirement": "Core Courses", "is_required": true }
  ]
}
```

| Field | Rules |
| --- | --- |
| `program.code` | Required, unique across files, upper-cased by the loader. |
| `program.name` | Required, whitespace-normalized. |
| `program.degree_type` | `bsc`, `bba`, `ba`, `bss`, `pharmd` or `other`. |
| `program.department` | Optional `pabx_directory.Department` name; created if missing. |
| `program.total_credits` | Optional; defaults to the sum of `requirements[].required_credits`. If given, it must equal that sum. |
| `program.catalog_year` | Optional, e.g. `2024`. |
| `program.id_prefix` | Optional **department code**: the last two digits of an NSU student ID that select this program (e.g. `42` for CSE). Exactly two digits when given, and unique among active programs — the import fails if another active program already uses it. Students whose `student_id` ends in this code get the program automatically; a declaration still overrides it. An administrator can change it later from the *Department codes* list in the Curriculum Admin tab. |
| `requirements[].kind` | `core`, `ged`, `math_science`, `major_elective`, `capstone`, `open_credit`, `other`. |
| `requirements[].required_credits` | 0 or more. |
| `requirements[].sort_order` | Display order. |
| `courses[].requirement` | Must match a requirement `name` exactly (case/space insensitive). |
| `courses[].is_required` | `true` for a must-take course, `false` for an eligible elective in that bucket. |
| `requirements[].courses` | Optional compact form: a list of course codes (or course objects) for that bucket, used instead of the flat `courses` list. |

Rules enforced by the loader:

- requirement names are unique within a program;
- at most **one** `open_credit` requirement per program;
- a course appears at most once per program (it sits in exactly one bucket);
- an unknown course code is **created** in the catalog, not rejected.

A minimal file can therefore be just a program and its buckets with nested
course codes:

```json
{
  "program": {"code": "BSCSE", "name": "B.Sc. in Computer Science and Engineering", "degree_type": "bsc"},
  "requirements": [
    {"name": "Core Courses", "kind": "core", "required_credits": 121,
     "courses": ["CSE115", "CSE215", "CSE225"]},
    {"name": "Open Credit", "kind": "open_credit", "required_credits": 9}
  ]
}
```

`verified` is informational: keep it `false` until the file has been checked
against the official curriculum sheet. The API does not expose it.

## Adding a program

1. Copy an existing file (e.g. `bscse.json`) to `<CODE>.json` — the filename is
   free, the `program.code` field is what matters.
2. Fill in the buckets and course codes from the official curriculum.
3. Make sure the bucket credits add up to `total_credits`.
4. Validate without writing: `python3 manage.py seed_curriculum --file cgpa/data/programs/<CODE>.json --dry-run`
5. Apply: `python3 manage.py seed_curriculum`

Courses in the catalog that are **not** listed here are what the app treats as
Open Credit candidates: completed outside courses fill the program's Open Credit
bucket in chronological order, and anything beyond its capacity is reported as
extra credits that do not count toward graduation.
