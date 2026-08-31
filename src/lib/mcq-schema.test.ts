import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");
const migrationsDir = join(repoRoot, "migrations");

function readMigration(prefix: string): string {
	if (!existsSync(migrationsDir)) {
		return "";
	}

	const name = readdirSync(migrationsDir).find(
		(file) => file.startsWith(prefix) && file.endsWith(".sql"),
	);

	return name ? readFileSync(join(migrationsDir, name), "utf8") : "";
}

/** The body of `CREATE TABLE <table> ( ... )`, without the wrapping statement. */
function tableBody(sql: string, table: string): string {
	const match = new RegExp(`CREATE TABLE\\s+${table}\\s*\\(([\\s\\S]*?)\\n\\);`, "i").exec(sql);
	return match?.[1] ?? "";
}

/**
 * Column definitions from a `CREATE TABLE` body, keyed by column name, so an
 * assertion can name one column and fail with a message that points at it.
 * Table-level constraints are skipped; assert on `tableBody` for those.
 */
function columnDefinitions(sql: string, table: string): Map<string, string> {
	const columns = new Map<string, string>();

	for (const line of tableBody(sql, table).split("\n")) {
		const definition = line.trim().replace(/,$/, "");
		if (/^(UNIQUE|CHECK|PRIMARY|FOREIGN|CONSTRAINT)\b/i.test(definition)) {
			continue;
		}

		const name = /^([a-z_]+)\s/i.exec(definition)?.[1];
		if (name) {
			columns.set(name.toLowerCase(), definition);
		}
	}

	return columns;
}

const sql = readMigration("0002");

describe("mcqs table", () => {
	const columns = columnDefinitions(sql, "mcqs");

	it("is created with a primary key id", () => {
		expect(sql).toMatch(/CREATE TABLE\s+mcqs\b/i);
		expect(columns.get("id")).toMatch(/PRIMARY KEY/i);
	});

	it("requires a name and a question", () => {
		expect(columns.get("name")).toMatch(/NOT NULL/i);
		expect(columns.get("question")).toMatch(/NOT NULL/i);
	});

	it("records the author as a required foreign key that protects existing questions", () => {
		const definition = columns.get("created_by_user_id") ?? "";

		expect(definition).toMatch(/NOT NULL/i);
		expect(definition).toMatch(/REFERENCES\s+users\s*\(\s*id\s*\)/i);
		expect(definition).toMatch(/ON DELETE RESTRICT/i);
	});

	it("timestamps rows on insert", () => {
		expect(columns.get("created_at")).toMatch(/DEFAULT\s+CURRENT_TIMESTAMP/i);
		expect(columns.get("updated_at")).toMatch(/DEFAULT\s+CURRENT_TIMESTAMP/i);
	});
});

describe("choices table", () => {
	const columns = columnDefinitions(sql, "choices");

	it("is created with a primary key id", () => {
		expect(sql).toMatch(/CREATE TABLE\s+choices\b/i);
		expect(columns.get("id")).toMatch(/PRIMARY KEY/i);
	});

	it("belongs to an mcq and is removed with it", () => {
		const definition = columns.get("mcq_id") ?? "";

		expect(definition).toMatch(/NOT NULL/i);
		expect(definition).toMatch(/REFERENCES\s+mcqs\s*\(\s*id\s*\)/i);
		expect(definition).toMatch(/ON DELETE CASCADE/i);
	});

	it("limits labels to the four choice letters and requires a body", () => {
		expect(columns.get("label")).toMatch(/NOT NULL/i);
		expect(columns.get("label")).toMatch(
			/CHECK\s*\(\s*label\s+IN\s*\(\s*'A',\s*'B',\s*'C',\s*'D'\s*\)/i,
		);
		expect(columns.get("body")).toMatch(/NOT NULL/i);
	});

	it("stores correctness as a 0/1 flag defaulting to incorrect", () => {
		const definition = columns.get("is_correct") ?? "";

		expect(definition).toMatch(/NOT NULL/i);
		expect(definition).toMatch(/DEFAULT\s+0/i);
		expect(definition).toMatch(/CHECK\s*\(\s*is_correct\s+IN\s*\(\s*0,\s*1\s*\)/i);
	});

	it("allows each label only once per mcq", () => {
		expect(tableBody(sql, "choices")).toMatch(/UNIQUE\s*\(\s*mcq_id,\s*label\s*\)/i);
	});

	it("allows at most one correct choice per mcq", () => {
		expect(sql).toMatch(
			/CREATE UNIQUE INDEX\s+\w+\s+ON\s+choices\s*\(\s*mcq_id\s*\)\s+WHERE\s+is_correct\s*=\s*1/i,
		);
	});
});

describe("attempts table", () => {
	const columns = columnDefinitions(sql, "attempts");

	it("is created with a primary key id", () => {
		expect(sql).toMatch(/CREATE TABLE\s+attempts\b/i);
		expect(columns.get("id")).toMatch(/PRIMARY KEY/i);
	});

	it("is removed along with the mcq and the choice it points at", () => {
		for (const [column, table] of [
			["mcq_id", "mcqs"],
			["choice_id", "choices"],
		]) {
			const definition = columns.get(column) ?? "";

			expect(definition).toMatch(/NOT NULL/i);
			expect(definition).toMatch(new RegExp(`REFERENCES\\s+${table}\\s*\\(\\s*id\\s*\\)`, "i"));
			expect(definition).toMatch(/ON DELETE CASCADE/i);
		}
	});

	it("attributes the attempt to a user whose deletion is blocked", () => {
		const definition = columns.get("user_id") ?? "";

		expect(definition).toMatch(/NOT NULL/i);
		expect(definition).toMatch(/REFERENCES\s+users\s*\(\s*id\s*\)/i);
		expect(definition).toMatch(/ON DELETE RESTRICT/i);
	});

	it("records whether the answer was correct at the time it was given", () => {
		const definition = columns.get("is_correct") ?? "";

		expect(definition).toMatch(/NOT NULL/i);
		expect(definition).toMatch(/CHECK\s*\(\s*is_correct\s+IN\s*\(\s*0,\s*1\s*\)/i);
		expect(columns.get("created_at")).toMatch(/DEFAULT\s+CURRENT_TIMESTAMP/i);
	});
});

describe("mcq migration as a whole", () => {
	it("leaves nothing behind from the single-table draft", () => {
		expect(sql).not.toMatch(/CREATE TABLE\s+questions\b/i);

		for (const column of ["title", "description", "choice_a", "choice_d", "correct_choice"]) {
			expect(sql).not.toMatch(new RegExp(`\\b${column}\\b`, "i"));
		}
	});

	it("references the users table without creating or altering it", () => {
		expect(sql).not.toMatch(/CREATE TABLE\s+users\b/i);
		expect(sql).not.toMatch(/ALTER TABLE\s+users\b/i);
		expect(readMigration("0001")).toMatch(/CREATE TABLE\s+users\b/i);
	});
});
