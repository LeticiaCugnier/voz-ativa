export const EDITORIAL_STATUSES = [
  "draft",
  "review",
  "approved",
  "scheduled",
  "published",
  "archived",
] as const;

export type EditorialStatus = (typeof EDITORIAL_STATUSES)[number];
export type EditorialPermission =
  | "news.create"
  | "news.manage"
  | "news.review"
  | "content.publish";
export type EditorialAction =
  | "submitForReview"
  | "approve"
  | "reject"
  | "publish"
  | "schedule"
  | "cancelSchedule"
  | "archive"
  | "reopen";

export interface EditorialActor {
  userId: number;
  permissionKeys: readonly string[];
}

export interface EditorialArticleState {
  status: EditorialStatus;
  createdByUserId: number | null;
  title: string;
  slug: string;
  body: string;
  bylineName: string | null;
  scheduledAt?: Date | null;
  publishedAt?: Date | null;
}

export class EditorialPolicyError extends Error {
  constructor(
    public readonly code: "FORBIDDEN" | "CONFLICT" | "BAD_REQUEST",
    message: string,
  ) {
    super(message);
    this.name = "EditorialPolicyError";
  }
}

function hasPermission(actor: EditorialActor, permission: EditorialPermission): boolean {
  return actor.permissionKeys.includes(permission);
}

function requirePermission(actor: EditorialActor, permission: EditorialPermission): void {
  if (!hasPermission(actor, permission)) {
    throw new EditorialPolicyError("FORBIDDEN", "Você não tem permissão para esta ação editorial.");
  }
}

function requireStatus(article: EditorialArticleState, expected: EditorialStatus): void {
  if (article.status !== expected) {
    throw new EditorialPolicyError(
      "CONFLICT",
      `A ação exige uma matéria no estado ${expected}.`,
    );
  }
}

function assertPublishable(article: EditorialArticleState): void {
  const complete =
    article.title.trim().length > 0 &&
    article.slug.trim().length > 0 &&
    article.body.trim().length > 0 &&
    Boolean(article.bylineName?.trim());

  if (!complete) {
    throw new EditorialPolicyError(
      "BAD_REQUEST",
      "Preencha título, slug, conteúdo e autoria pública antes de publicar ou agendar.",
    );
  }
}

export function canEditArticle(actor: EditorialActor, article: EditorialArticleState): boolean {
  if (article.status === "archived") return false;
  if (hasPermission(actor, "news.manage")) return true;
  return (
    article.status === "draft" &&
    article.createdByUserId === actor.userId &&
    hasPermission(actor, "news.create")
  );
}

export function canReadArticle(
  article: Pick<EditorialArticleState, "status" | "publishedAt" | "createdByUserId">,
  actor: EditorialActor | null,
  now = new Date(),
): boolean {
  if (isPubliclyVisibleArticle(article, now)) return true;
  if (!actor) return false;
  if (hasPermission(actor, "news.review") && article.status !== "archived") {
    return true;
  }
  if (hasPermission(actor, "news.manage")) return true;
  return article.createdByUserId === actor.userId && hasPermission(actor, "news.create");
}

export function isPubliclyVisibleArticle(
  article: Pick<EditorialArticleState, "status" | "publishedAt">,
  now = new Date(),
): boolean {
  return (
    article.status === "published" &&
    article.publishedAt instanceof Date &&
    article.publishedAt.getTime() <= now.getTime()
  );
}

export function transitionEditorialArticle(input: {
  action: EditorialAction;
  actor: EditorialActor;
  article: EditorialArticleState;
  now?: Date;
  scheduledAt?: Date | null;
}): EditorialStatus {
  const { action, actor, article, now = new Date() } = input;

  switch (action) {
    case "submitForReview": {
      requireStatus(article, "draft");
      if (
        !hasPermission(actor, "news.manage") &&
        !(hasPermission(actor, "news.create") && article.createdByUserId === actor.userId)
      ) {
        throw new EditorialPolicyError("FORBIDDEN", "Você só pode enviar seus próprios rascunhos.");
      }
      return "review";
    }
    case "approve":
      requireStatus(article, "review");
      requirePermission(actor, "news.review");
      return "approved";
    case "reject":
      requireStatus(article, "review");
      requirePermission(actor, "news.review");
      return "draft";
    case "publish":
      requireStatus(article, "approved");
      requirePermission(actor, "content.publish");
      assertPublishable(article);
      return "published";
    case "schedule": {
      requireStatus(article, "approved");
      requirePermission(actor, "content.publish");
      assertPublishable(article);
      const scheduledAt = input.scheduledAt;
      if (!(scheduledAt instanceof Date) || !Number.isFinite(scheduledAt.getTime())) {
        throw new EditorialPolicyError("BAD_REQUEST", "Informe uma data de agendamento válida.");
      }
      if (scheduledAt.getTime() <= now.getTime()) {
        throw new EditorialPolicyError("BAD_REQUEST", "O agendamento deve estar no futuro.");
      }
      return "scheduled";
    }
    case "cancelSchedule":
      requireStatus(article, "scheduled");
      requirePermission(actor, "content.publish");
      if (article.scheduledAt && article.scheduledAt.getTime() <= now.getTime()) {
        throw new EditorialPolicyError("CONFLICT", "O horário do agendamento já chegou.");
      }
      return "approved";
    case "archive":
      requireStatus(article, "published");
      requirePermission(actor, "news.manage");
      return "archived";
    case "reopen":
      requireStatus(article, "archived");
      requirePermission(actor, "news.manage");
      return "draft";
  }
}
