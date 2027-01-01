import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import type {
  CreateProjectInput,
  ProjectStatus,
  UpdateProjectInput,
} from "@/lib/validators/project";
import { getDb } from "@/server/db/client";
import {
  conversations,
  documents,
  projects,
  projectSkills,
  skills,
} from "@/server/db/schema";
import { removeWorkspace } from "@/server/harness/workspace";
import { removeUploadedFile } from "@/server/rag/storage";
import type { ConversationSummary } from "./conversations";

export interface SkillSummary {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  builtIn: boolean;
}

export interface DocumentSummary {
  id: string;
  filename: string;
  mime: string;
  size: number;
  pageCount: number | null;
  status: "processing" | "ready" | "failed";
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  conversationCount: number;
  documentCount: number;
  skills: SkillSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail extends ProjectSummary {
  conversations: ConversationSummary[];
  documents: DocumentSummary[];
}

export async function listAvailableSkills(): Promise<SkillSummary[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: skills.id,
      name: skills.name,
      description: skills.description,
      enabled: skills.enabled,
      builtIn: skills.builtIn,
    })
    .from(skills)
    .orderBy(asc(skills.name));
  return rows;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = getDb();
  const projectRows = await db
    .select()
    .from(projects)
    .orderBy(desc(projects.updatedAt));

  if (projectRows.length === 0) return [];

  const projectIds = projectRows.map((p) => p.id);

  const [convCounts, docCounts, skillLinks] = await Promise.all([
    db
      .select({
        projectId: conversations.projectId,
        count: sql<string>`count(*)`,
      })
      .from(conversations)
      .where(inArray(conversations.projectId, projectIds))
      .groupBy(conversations.projectId),
    db
      .select({
        projectId: documents.projectId,
        count: sql<string>`count(*)`,
      })
      .from(documents)
      .where(inArray(documents.projectId, projectIds))
      .groupBy(documents.projectId),
    db
      .select({
        projectId: projectSkills.projectId,
        id: skills.id,
        name: skills.name,
        description: skills.description,
        enabled: skills.enabled,
        builtIn: skills.builtIn,
      })
      .from(projectSkills)
      .innerJoin(skills, eq(projectSkills.skillId, skills.id))
      .where(inArray(projectSkills.projectId, projectIds))
      .orderBy(asc(skills.name)),
  ]);

  const convCountMap = new Map<string, number>();
  for (const row of convCounts) {
    if (row.projectId) convCountMap.set(row.projectId, Number(row.count));
  }

  const docCountMap = new Map<string, number>();
  for (const row of docCounts) {
    if (row.projectId) docCountMap.set(row.projectId, Number(row.count));
  }

  const skillsMap = new Map<string, SkillSummary[]>();
  for (const row of skillLinks) {
    const list = skillsMap.get(row.projectId) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      description: row.description,
      enabled: row.enabled,
      builtIn: row.builtIn,
    });
    skillsMap.set(row.projectId, list);
  }

  return projectRows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    conversationCount: convCountMap.get(row.id) ?? 0,
    documentCount: docCountMap.get(row.id) ?? 0,
    skills: skillsMap.get(row.id) ?? [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function getProjectDetail(id: string): Promise<ProjectDetail | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, id))
    .limit(1);

  if (!row) return null;

  const [convRows, docRows, skillRows] = await Promise.all([
    db
      .select()
      .from(conversations)
      .where(eq(conversations.projectId, id))
      .orderBy(desc(conversations.updatedAt)),
    db
      .select({
        id: documents.id,
        filename: documents.filename,
        mime: documents.mime,
        size: documents.size,
        pageCount: documents.pageCount,
        status: documents.status,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .where(eq(documents.projectId, id))
      .orderBy(desc(documents.createdAt)),
    db
      .select({
        id: skills.id,
        name: skills.name,
        description: skills.description,
        enabled: skills.enabled,
        builtIn: skills.builtIn,
      })
      .from(projectSkills)
      .innerJoin(skills, eq(projectSkills.skillId, skills.id))
      .where(eq(projectSkills.projectId, id))
      .orderBy(asc(skills.name)),
  ]);

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    conversationCount: convRows.length,
    documentCount: docRows.length,
    skills: skillRows,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    conversations: convRows.map((c) => ({
      id: c.id,
      projectId: c.projectId,
      title: c.title,
      providerId: c.providerId,
      model: c.model,
      mode: c.mode,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
    documents: docRows.map((d) => ({
      id: d.id,
      filename: d.filename,
      mime: d.mime,
      size: d.size,
      pageCount: d.pageCount,
      status: d.status,
      createdAt: d.createdAt.toISOString(),
    })),
  };
}

async function replaceProjectSkills(projectId: string, skillIds: string[]) {
  const db = getDb();
  await db.delete(projectSkills).where(eq(projectSkills.projectId, projectId));
  const uniqueIds = Array.from(new Set(skillIds));
  if (uniqueIds.length === 0) return;

  const existingSkills = await db
    .select({ id: skills.id })
    .from(skills)
    .where(inArray(skills.id, uniqueIds));

  if (existingSkills.length > 0) {
    await db
      .insert(projectSkills)
      .values(
        existingSkills.map((s) => ({
          projectId,
          skillId: s.id,
        })),
      )
      .onConflictDoNothing();
  }
}

export async function createProject(
  input: CreateProjectInput,
): Promise<ProjectDetail> {
  const db = getDb();
  const [created] = await db
    .insert(projects)
    .values({
      name: input.name,
      description: input.description ?? "",
      status: input.status ?? "in_progress",
    })
    .returning();

  if (!created) {
    throw new Error("Gagal membuat project baru.");
  }

  if (input.skillIds && input.skillIds.length > 0) {
    await replaceProjectSkills(created.id, input.skillIds);
  }

  const detail = await getProjectDetail(created.id);
  if (!detail) {
    throw new Error("Gagal memuat project setelah disimpan.");
  }
  return detail;
}

export async function updateProject(
  id: string,
  input: Partial<UpdateProjectInput>,
): Promise<ProjectDetail | null> {
  const db = getDb();
  const [existing] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, id))
    .limit(1);

  if (!existing) return null;

  const patch: Partial<typeof projects.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.status !== undefined) patch.status = input.status;

  await db.update(projects).set(patch).where(eq(projects.id, id));

  if (input.skillIds !== undefined) {
    await replaceProjectSkills(id, input.skillIds);
  }

  return getProjectDetail(id);
}

export async function deleteProject(id: string): Promise<boolean> {
  const db = getDb();
  const projectDocs = await db
    .select({ path: documents.path })
    .from(documents)
    .where(eq(documents.projectId, id));

  const deleted = await db
    .delete(projects)
    .where(eq(projects.id, id))
    .returning({ id: projects.id });

  if (deleted.length === 0) return false;

  await Promise.allSettled([
    ...projectDocs.map((doc) => removeUploadedFile(doc.path)),
    removeWorkspace(id),
  ]);
  return true;
}
