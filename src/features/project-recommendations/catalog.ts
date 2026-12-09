import type { CareerRoleComparison } from "../skill-gap/model";

type Resource = CareerRoleComparison["missing"][number]["resources"][number];
type ProjectIdea = {
  code: string;
  roleCode: string;
  title: string;
  description: string;
  difficulty: "Beginner" | "Intermediate";
  prerequisites: string;
  stack: string[];
  skills: { code: string; name: string }[];
  topics: string[];
  milestones: { code: string; label: string }[];
  outcomes: string[];
  resources: Resource[];
};

const python = { code: "python", name: "Python" };
const sql = { code: "sql", name: "SQL" };
const git = { code: "git", name: "Git" };
const r = { code: "r", name: "R" };
const verifiedOn = "2026-12-09";

// Stable codes identify the build briefs and their checklists in saved Student projects.
export const projectIdeas: readonly ProjectIdea[] = [
  {
    code: "study-session-logger", roleCode: "15-1252.00", title: "Study Session Logger",
    description: "Build a local command-line tool that logs study sessions and reports weekly time by subject.",
    difficulty: "Beginner", prerequisites: "Basic terminal navigation and an editor. Learn Python functions before building the commands.",
    stack: ["Python", "SQLite", "Git"], skills: [python, sql, git],
    topics: ["software development", "command line", "productivity", "databases", "sqlite"],
    milestones: [
      { code: "commands", label: "Define the log and summary commands and validate duration and date inputs." },
      { code: "storage", label: "Store entries in SQLite and write a parameterized query for weekly totals." },
      { code: "tests", label: "Test invalid input and empty weeks, then document setup and example commands." },
    ],
    outcomes: ["Validate command-line input and persist records safely.", "Summarize records with SQL and document a reproducible workflow."],
    resources: [
      { title: "SQLite in Python", url: "https://docs.python.org/3/library/sqlite3.html", publisher: "Python documentation", verifiedOn },
    ],
  },
  {
    code: "library-loan-reports", roleCode: "15-1252.00", title: "Library Loan Reports",
    description: "Build a small database and reporting script for an imaginary library using sample book and loan records.",
    difficulty: "Intermediate", prerequisites: "Basic Python functions and SQL SELECT queries. Start with joins before implementing reports.",
    stack: ["PostgreSQL", "Python", "Git"], skills: [sql, python, git],
    topics: ["database design", "databases", "postgresql", "reporting", "backend development"],
    milestones: [
      { code: "schema", label: "Create related book and loan tables with keys and sample records." },
      { code: "queries", label: "Write and check queries for open loans and the most-borrowed books." },
      { code: "export", label: "Export a report from Python and verify it against known totals." },
    ],
    outcomes: ["Design a relational schema and use joins and aggregates.", "Verify a repeatable reporting workflow against expected results."],
    resources: [
      { title: "The SQL Language", url: "https://www.postgresql.org/docs/current/tutorial-sql.html", publisher: "PostgreSQL documentation", verifiedOn },
    ],
  },
  {
    code: "transit-delay-analysis", roleCode: "15-2051.00", title: "Transit Delay Analysis",
    description: "Compare route delays across time bands using published or self-generated schedules and arrival records.",
    difficulty: "Beginner", prerequisites: "Basic Python expressions and familiarity with rows and columns in a CSV file.",
    stack: ["Python", "pandas", "Matplotlib"], skills: [python],
    topics: ["data science", "data analysis", "visualization", "statistics", "pandas"],
    milestones: [
      { code: "clean", label: "Load the data and document how missing and invalid timestamps are handled." },
      { code: "summaries", label: "Calculate delays and compare median delay and sample size across routes and time bands." },
      { code: "charts", label: "Create a chart and explain coverage and limitations in a short analysis note." },
    ],
    outcomes: ["Clean tabular data and calculate grouped statistics.", "Communicate findings with a reproducible chart and documented limitations."],
    resources: [
      { title: "pandas getting started tutorials", url: "https://pandas.pydata.org/docs/getting_started/intro_tutorials/index.html", publisher: "pandas documentation", verifiedOn },
    ],
  },
  {
    code: "weather-trends", roleCode: "15-2051.00", title: "Weather Trends Explorer",
    description: "Explore seasonal rainfall patterns in a public weather CSV and show how incomplete observations affect comparisons.",
    difficulty: "Intermediate", prerequisites: "Basic descriptive statistics and spreadsheet familiarity. Practise loading and summarizing a CSV in R first.",
    stack: ["R", "ggplot2"], skills: [r],
    topics: ["data science", "data visualization", "visualization", "statistics", "weather", "ggplot2"],
    milestones: [
      { code: "coverage", label: "Import the CSV and measure reporting coverage for each month." },
      { code: "aggregate", label: "Aggregate rainfall by season and flag seasons with incomplete observations." },
      { code: "plot", label: "Create a labeled comparison plot and document how missing days affect the interpretation." },
    ],
    outcomes: ["Prepare and aggregate dated records in R.", "Present seasonal comparisons with coverage and interpretation limits."],
    resources: [
      { title: "An Introduction to R", url: "https://cran.r-project.org/doc/manuals/r-release/R-intro.html", publisher: "R Core Team", verifiedOn },
      { title: "ggplot2 documentation", url: "https://ggplot2.tidyverse.org/", publisher: "tidyverse", verifiedOn },
    ],
  },
];
