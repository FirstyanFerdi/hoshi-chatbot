import { and, asc, eq } from "drizzle-orm";
import type { CreateSkillInput, UpdateSkillInput } from "@/lib/validators/skill";
import { getDb } from "@/server/db/client";
import { projectSkills, skills } from "@/server/db/schema";

export interface SkillDTO {
  id: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
  builtIn: boolean;
  createdAt: string;
  updatedAt: string;
}

function toSkillDTO(row: typeof skills.$inferSelect): SkillDTO {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    instructions: row.instructions,
    enabled: row.enabled,
    builtIn: row.builtIn,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAllSkills(): Promise<SkillDTO[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(skills)
    .orderBy(asc(skills.builtIn), asc(skills.name));
  return rows.map(toSkillDTO);
}

export async function getSkillById(id: string): Promise<SkillDTO | null> {
  const db = getDb();
  const rows = await db.select().from(skills).where(eq(skills.id, id)).limit(1);
  return rows[0] ? toSkillDTO(rows[0]) : null;
}

export async function getEnabledSkillsForProject(
  projectId: string | null | undefined,
): Promise<Array<{ name: string; instructions: string }>> {
  if (!projectId) return [];
  const db = getDb();
  return db
    .select({
      name: skills.name,
      instructions: skills.instructions,
    })
    .from(projectSkills)
    .innerJoin(skills, eq(projectSkills.skillId, skills.id))
    .where(and(eq(projectSkills.projectId, projectId), eq(skills.enabled, true)))
    .orderBy(asc(skills.name));
}

export async function createSkill(input: CreateSkillInput): Promise<SkillDTO> {
  const db = getDb();
  const [created] = await db
    .insert(skills)
    .values({
      name: input.name,
      description: input.description ?? "",
      instructions: input.instructions,
      enabled: input.enabled ?? true,
      builtIn: false,
    })
    .returning();
  if (!created) {
    throw new Error("Gagal membuat skill baru.");
  }
  return toSkillDTO(created);
}

export async function updateSkill(
  id: string,
  input: Partial<UpdateSkillInput>,
): Promise<SkillDTO | null> {
  const db = getDb();
  const patch: Partial<typeof skills.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.instructions !== undefined) patch.instructions = input.instructions;
  if (input.enabled !== undefined) patch.enabled = input.enabled;

  const [updated] = await db
    .update(skills)
    .set(patch)
    .where(eq(skills.id, id))
    .returning();

  return updated ? toSkillDTO(updated) : null;
}

export async function deleteSkill(
  id: string,
): Promise<{ deleted: boolean; builtInBlocked?: boolean }> {
  const db = getDb();
  const [existing] = await db
    .select({ id: skills.id, builtIn: skills.builtIn })
    .from(skills)
    .where(eq(skills.id, id))
    .limit(1);

  if (!existing) return { deleted: false };
  if (existing.builtIn) return { deleted: false, builtInBlocked: true };

  await db.delete(skills).where(eq(skills.id, id));
  return { deleted: true };
}
