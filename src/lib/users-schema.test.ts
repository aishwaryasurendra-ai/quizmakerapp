import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../..");

function loadMigrationSql(): string {
	const migrationsDir = join(repoRoot, "migrations");
	if (!existsSync(migrationsDir)) {
		return "";
	}

	return readdirSync(migrationsDir)
		.filter((name) => name.endsWith(".sql"))
		.map((name) => readFileSync(join(migrationsDir, name), "utf8"))
		.join("\n");
}

function parseWranglerJsonc(): Record<string, unknown> {
	const raw = readFileSync(join(repoRoot, "wrangler.jsonc"), "utf8");
	const withoutBlockComments = raw.replace(/\/\*[\s\S]*?\*\//g, "");
	const withoutLineComments = withoutBlockComments.replace(/^\s*\/\/.*$/gm, "");
	return JSON.parse(withoutLineComments) as Record<string, unknown>;
}

describe("users table migration", () => {
	it("creates users with the required columns, primary key, and unique username/email", () => {
		const sql = loadMigrationSql();

		expect(sql).toMatch(/CREATE TABLE\s+users\b/i);
		expect(sql).toMatch(/\bid\b[^,\n]*PRIMARY KEY/i);
		expect(sql).toMatch(/\bfirst_name\b/i);
		expect(sql).toMatch(/\blast_name\b/i);
		expect(sql).toMatch(/\busername\b[^,\n]*UNIQUE/i);
		expect(sql).toMatch(/\bemail\b[^,\n]*UNIQUE/i);
		expect(sql).toMatch(/\bpassword_hash\b/i);
		expect(sql).toMatch(/\bpassword_salt\b/i);
		expect(sql).toMatch(/\bcreated_at\b/i);
		expect(sql).toMatch(/\bupdated_at\b/i);
	});
});

describe("wrangler D1 binding", () => {
	it("defines a d1_databases binding named DB", () => {
		const config = parseWranglerJsonc();
		const databases = config.d1_databases;

		expect(Array.isArray(databases)).toBe(true);
		expect(databases as unknown[]).toEqual(
			expect.arrayContaining([expect.objectContaining({ binding: "DB" })]),
		);
	});
});
