import { Inject, Injectable } from '@nestjs/common';
import type { BroadReadingGenre, ReadingInsightsSharingLevel } from '@bookorbit/types';
import { and, asc, count, desc, eq, gte, gt, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

import { DB } from '../../db';
import * as schema from '../../db/schema';

type Db = NodePgDatabase<typeof schema>;

@Injectable()
export class SharedReadingInsightsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  getSharingSettings(userId: number) {
    return this.db.query.users.findFirst({
      columns: { id: true, readingInsightsSharingLevel: true, readingInsightsConsentedAt: true },
      where: eq(schema.users.id, userId),
    });
  }

  async updateSharingSettings(userId: number, sharingLevel: ReadingInsightsSharingLevel, consentedAt: Date | null) {
    const [row] = await this.db
      .update(schema.users)
      .set({ readingInsightsSharingLevel: sharingLevel, readingInsightsConsentedAt: consentedAt })
      .where(eq(schema.users.id, userId))
      .returning({
        sharingLevel: schema.users.readingInsightsSharingLevel,
        consentedAt: schema.users.readingInsightsConsentedAt,
      });
    return row;
  }

  updateSharingSettingsAndCleanup(userId: number, sharingLevel: ReadingInsightsSharingLevel, consentedAt: Date | null) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(schema.users)
        .set({ readingInsightsSharingLevel: sharingLevel, readingInsightsConsentedAt: consentedAt })
        .where(eq(schema.users.id, userId))
        .returning({
          sharingLevel: schema.users.readingInsightsSharingLevel,
          consentedAt: schema.users.readingInsightsConsentedAt,
        });
      if (!row || sharingLevel !== 'private') return row;
      await tx.delete(schema.readingInsightViewerGrants).where(eq(schema.readingInsightViewerGrants.subjectUserId, userId));
      await tx.delete(schema.sharedReadingInsightViewSessions).where(eq(schema.sharedReadingInsightViewSessions.subjectUserId, userId));
      return row;
    });
  }

  async listViewers(subjectUserId: number, page: number, pageSize: number, search?: string) {
    const conditions = [eq(schema.readingInsightViewerGrants.subjectUserId, subjectUserId)];
    const pattern = this.searchPattern(search);
    if (pattern) conditions.push(or(ilike(schema.users.name, pattern), ilike(schema.users.username, pattern))!);
    const where = and(...conditions);
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({
          viewerUserId: schema.users.id,
          name: schema.users.name,
          username: schema.users.username,
          grantedAt: schema.readingInsightViewerGrants.createdAt,
        })
        .from(schema.readingInsightViewerGrants)
        .innerJoin(schema.users, eq(schema.users.id, schema.readingInsightViewerGrants.viewerUserId))
        .where(where)
        .orderBy(asc(schema.users.name), asc(schema.users.id))
        .limit(pageSize)
        .offset(page * pageSize),
      this.db
        .select({ total: count() })
        .from(schema.readingInsightViewerGrants)
        .innerJoin(schema.users, eq(schema.users.id, schema.readingInsightViewerGrants.viewerUserId))
        .where(where),
    ]);
    return { items, total: Number(total) };
  }

  async listEligibleViewers(subjectUserId: number, page: number, pageSize: number, search?: string) {
    const conditions = [eq(schema.users.active, true), ne(schema.users.id, subjectUserId)];
    const pattern = this.searchPattern(search);
    if (pattern) conditions.push(or(ilike(schema.users.name, pattern), ilike(schema.users.username, pattern))!);
    const where = and(...conditions);
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({ viewerUserId: schema.users.id, name: schema.users.name, username: schema.users.username })
        .from(schema.users)
        .where(where)
        .orderBy(asc(schema.users.name), asc(schema.users.id))
        .limit(pageSize)
        .offset(page * pageSize),
      this.db.select({ total: count() }).from(schema.users).where(where),
    ]);
    return { items, total: Number(total) };
  }

  async grantViewer(subjectUserId: number, viewerUserId: number) {
    return this.db.transaction(async (tx) => {
      const [viewer] = await tx
        .select({ viewerUserId: schema.users.id, name: schema.users.name, username: schema.users.username })
        .from(schema.users)
        .where(and(eq(schema.users.id, viewerUserId), eq(schema.users.active, true), ne(schema.users.id, subjectUserId)))
        .limit(1);
      if (!viewer) return undefined;
      await tx.insert(schema.readingInsightViewerGrants).values({ subjectUserId, viewerUserId }).onConflictDoNothing();
      const [grant] = await tx
        .select({ grantedAt: schema.readingInsightViewerGrants.createdAt })
        .from(schema.readingInsightViewerGrants)
        .where(
          and(eq(schema.readingInsightViewerGrants.subjectUserId, subjectUserId), eq(schema.readingInsightViewerGrants.viewerUserId, viewerUserId)),
        )
        .limit(1);
      return grant ? { ...viewer, grantedAt: grant.grantedAt } : undefined;
    });
  }

  async revokeViewer(subjectUserId: number, viewerUserId: number) {
    return this.db.transaction(async (tx) => {
      const deleted = await tx
        .delete(schema.readingInsightViewerGrants)
        .where(
          and(eq(schema.readingInsightViewerGrants.subjectUserId, subjectUserId), eq(schema.readingInsightViewerGrants.viewerUserId, viewerUserId)),
        )
        .returning({ viewerUserId: schema.readingInsightViewerGrants.viewerUserId });
      await tx
        .delete(schema.sharedReadingInsightViewSessions)
        .where(
          and(
            eq(schema.sharedReadingInsightViewSessions.subjectUserId, subjectUserId),
            eq(schema.sharedReadingInsightViewSessions.viewerUserId, viewerUserId),
          ),
        );
      return deleted.length > 0;
    });
  }

  async listSharedWithViewer(viewerUserId: number, page: number, pageSize: number) {
    const where = and(
      eq(schema.readingInsightViewerGrants.viewerUserId, viewerUserId),
      eq(schema.users.active, true),
      ne(schema.users.readingInsightsSharingLevel, 'private'),
    );
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({
          subjectUserId: schema.users.id,
          name: schema.users.name,
          sharingLevel: schema.users.readingInsightsSharingLevel,
        })
        .from(schema.readingInsightViewerGrants)
        .innerJoin(schema.users, eq(schema.users.id, schema.readingInsightViewerGrants.subjectUserId))
        .where(where)
        .orderBy(asc(schema.users.name), asc(schema.users.id))
        .limit(pageSize)
        .offset(page * pageSize),
      this.db
        .select({ total: count() })
        .from(schema.readingInsightViewerGrants)
        .innerJoin(schema.users, eq(schema.users.id, schema.readingInsightViewerGrants.subjectUserId))
        .where(where),
    ]);
    return { items, total: Number(total) };
  }

  async getGrantedSubject(viewerUserId: number, subjectUserId: number) {
    const [subject] = await this.db
      .select({
        subjectUserId: schema.users.id,
        name: schema.users.name,
        readingInsightsSharingLevel: schema.users.readingInsightsSharingLevel,
      })
      .from(schema.readingInsightViewerGrants)
      .innerJoin(schema.users, eq(schema.users.id, schema.readingInsightViewerGrants.subjectUserId))
      .where(
        and(
          eq(schema.readingInsightViewerGrants.viewerUserId, viewerUserId),
          eq(schema.readingInsightViewerGrants.subjectUserId, subjectUserId),
          eq(schema.users.active, true),
          ne(schema.users.readingInsightsSharingLevel, 'private'),
        ),
      )
      .limit(1);
    return subject;
  }

  createViewSession(values: typeof schema.sharedReadingInsightViewSessions.$inferInsert) {
    return this.db.transaction(async (tx) => {
      const expiredSessions = tx
        .select({ id: schema.sharedReadingInsightViewSessions.id })
        .from(schema.sharedReadingInsightViewSessions)
        .where(lte(schema.sharedReadingInsightViewSessions.expiresAt, new Date()))
        .limit(1000);
      await tx.delete(schema.sharedReadingInsightViewSessions).where(inArray(schema.sharedReadingInsightViewSessions.id, expiredSessions));
      await tx.insert(schema.sharedReadingInsightViewSessions).values(values);
    });
  }

  getViewSession(id: string, viewerUserId: number, subjectUserId: number) {
    return this.db.query.sharedReadingInsightViewSessions.findFirst({
      where: and(
        eq(schema.sharedReadingInsightViewSessions.id, id),
        eq(schema.sharedReadingInsightViewSessions.viewerUserId, viewerUserId),
        eq(schema.sharedReadingInsightViewSessions.subjectUserId, subjectUserId),
        gt(schema.sharedReadingInsightViewSessions.expiresAt, new Date()),
      ),
    });
  }

  async getSummary(userId: number, days: number) {
    const since = this.since(days);
    const sinceDay = since.toISOString().slice(0, 10);
    const broadGenre = sql<BroadReadingGenre>`case
      when lower(${schema.genres.name}) ~ '(science[ -]?fiction|sci[ -]?fi|wissenschaftliche fiktion|znanstvena fantastika)' then 'science_fiction'
      when lower(${schema.genres.name}) ~ '(fantasy|fantastik|fantasie|fantaz)' then 'fantasy'
      when lower(${schema.genres.name}) ~ '(mystery|thriller|crime|krimi|misdaad|misterij|triler)' then 'mystery_thriller'
      when lower(${schema.genres.name}) ~ '(romance|romantik|romantiek|ljubezen)' then 'romance'
      when lower(${schema.genres.name}) ~ '(horror|grozljiv)' then 'horror'
      when lower(${schema.genres.name}) ~ '(history|histor|geschichte|geschiedenis|zgodovin|biograph|biograf|memoir)' then 'history_biography'
      when lower(${schema.genres.name}) ~ '(science|wissenschaft|wetenschap|znanost|technology|technologie|tehnolog)' then 'science_technology'
      when lower(${schema.genres.name}) ~ '(business|wirtschaft|bedrijf|poslov|econom|ökonom|ekonom)' then 'business_economics'
      when lower(${schema.genres.name}) ~ '(self[ -]?help|personal development|selbsthilfe|zelfhulp|samopomoč)' then 'self_development'
      when lower(${schema.genres.name}) ~ '(society|culture|gesellschaft|maatschapp|družb|kultur|politic|politik|philos|relig)' then 'society_culture'
      when lower(${schema.genres.name}) ~ '(children|young adult|kinder|jugend|kinderen|jeugd|otro|mladin)' then 'children_young_adult'
      when lower(${schema.genres.name}) ~ '(comic|graphic novel|strip|risoroman)' then 'comics_graphic_novels'
      when lower(${schema.genres.name}) ~ '(poetry|lyrik|poëzie|poez)' then 'poetry'
      else 'other'
    end`;
    const genreSessions = this.db
      .select({
        sessionId: schema.readingSessions.id,
        name: broadGenre.as('name'),
        readingSeconds: schema.readingSessions.durationSeconds,
      })
      .from(schema.readingSessions)
      .innerJoin(schema.bookGenres, eq(schema.bookGenres.bookId, schema.readingSessions.bookId))
      .innerJoin(schema.genres, eq(schema.genres.id, schema.bookGenres.genreId))
      .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
      .groupBy(schema.readingSessions.id, schema.readingSessions.durationSeconds, broadGenre)
      .as('genre_sessions');
    const [daily, statusRows, formats, genres, sources] = await Promise.all([
      this.db
        .select({
          day: schema.userReadingDailyStats.day,
          readingSeconds: sql<number>`coalesce(sum(${schema.userReadingDailyStats.readingSeconds}), 0)::int`,
          sessionsCount: sql<number>`coalesce(sum(${schema.userReadingDailyStats.sessionsCount}), 0)::int`,
        })
        .from(schema.userReadingDailyStats)
        .where(and(eq(schema.userReadingDailyStats.userId, userId), gte(schema.userReadingDailyStats.day, sinceDay)))
        .groupBy(schema.userReadingDailyStats.day)
        .orderBy(schema.userReadingDailyStats.day),
      this.db
        .select({
          booksStarted: sql<number>`count(*) filter (where ${schema.userBookStatus.startedAt} >= ${since})::int`,
          booksCompleted: sql<number>`count(*) filter (where ${schema.userBookStatus.finishedAt} >= ${since})::int`,
        })
        .from(schema.userBookStatus)
        .where(eq(schema.userBookStatus.userId, userId)),
      this.db
        .select({
          name: sql<string>`coalesce(upper(${schema.bookFiles.format}), 'UNKNOWN')`,
          readingSeconds: sql<number>`sum(${schema.readingSessions.durationSeconds})::int`,
        })
        .from(schema.readingSessions)
        .leftJoin(schema.bookFiles, eq(schema.bookFiles.id, schema.readingSessions.bookFileId))
        .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
        .groupBy(sql`coalesce(upper(${schema.bookFiles.format}), 'UNKNOWN')`)
        .orderBy(desc(sql`sum(${schema.readingSessions.durationSeconds})`))
        .limit(10),
      this.db
        .select({
          name: genreSessions.name,
          readingSeconds: sql<number>`sum(${genreSessions.readingSeconds})::int`,
        })
        .from(genreSessions)
        .groupBy(genreSessions.name)
        .orderBy(desc(sql`sum(${genreSessions.readingSeconds})`))
        .limit(14),
      this.db
        .select({
          source: sql<string>`coalesce(${schema.readingSessions.source}, 'unknown')`,
          readingSeconds: sql<number>`sum(${schema.readingSessions.durationSeconds})::int`,
          sessionsCount: sql<number>`count(*)::int`,
        })
        .from(schema.readingSessions)
        .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
        .groupBy(schema.readingSessions.source)
        .orderBy(desc(sql`sum(${schema.readingSessions.durationSeconds})`)),
    ]);

    return { daily, status: statusRows[0] ?? { booksStarted: 0, booksCompleted: 0 }, formats, genres, sources };
  }

  async getDetail(userId: number, days: number) {
    const since = this.since(days);
    const [topBooks, recentBooks, topAuthors, topGenres, topSeries, topNarrators] = await Promise.all([
      this.bookRanking(userId, since, 'reading'),
      this.bookRanking(userId, since, 'recent'),
      this.db
        .select({ name: schema.authors.name, readingSeconds: sql<number>`sum(${schema.readingSessions.durationSeconds})::int` })
        .from(schema.readingSessions)
        .innerJoin(schema.bookAuthors, eq(schema.bookAuthors.bookId, schema.readingSessions.bookId))
        .innerJoin(schema.authors, eq(schema.authors.id, schema.bookAuthors.authorId))
        .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
        .groupBy(schema.authors.id, schema.authors.name)
        .orderBy(desc(sql`sum(${schema.readingSessions.durationSeconds})`))
        .limit(10),
      this.db
        .select({ name: schema.genres.name, readingSeconds: sql<number>`sum(${schema.readingSessions.durationSeconds})::int` })
        .from(schema.readingSessions)
        .innerJoin(schema.bookGenres, eq(schema.bookGenres.bookId, schema.readingSessions.bookId))
        .innerJoin(schema.genres, eq(schema.genres.id, schema.bookGenres.genreId))
        .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
        .groupBy(schema.genres.id, schema.genres.name)
        .orderBy(desc(sql`sum(${schema.readingSessions.durationSeconds})`))
        .limit(10),
      this.db
        .select({ name: schema.bookSeries.name, readingSeconds: sql<number>`sum(${schema.readingSessions.durationSeconds})::int` })
        .from(schema.readingSessions)
        .innerJoin(schema.bookSeriesMemberships, eq(schema.bookSeriesMemberships.bookId, schema.readingSessions.bookId))
        .innerJoin(schema.bookSeries, eq(schema.bookSeries.id, schema.bookSeriesMemberships.seriesId))
        .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
        .groupBy(schema.bookSeries.id, schema.bookSeries.name)
        .orderBy(desc(sql`sum(${schema.readingSessions.durationSeconds})`))
        .limit(10),
      this.db
        .select({ name: schema.narrators.name, readingSeconds: sql<number>`sum(${schema.readingSessions.durationSeconds})::int` })
        .from(schema.readingSessions)
        .innerJoin(schema.bookNarrators, eq(schema.bookNarrators.bookId, schema.readingSessions.bookId))
        .innerJoin(schema.narrators, eq(schema.narrators.id, schema.bookNarrators.narratorId))
        .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
        .groupBy(schema.narrators.id, schema.narrators.name)
        .orderBy(desc(sql`sum(${schema.readingSessions.durationSeconds})`))
        .limit(10),
    ]);
    return { topBooks, recentBooks, topAuthors, topGenres, topSeries, topNarrators };
  }

  private bookRanking(userId: number, since: Date, order: 'reading' | 'recent') {
    const readingSeconds = sql<number>`sum(${schema.readingSessions.durationSeconds})::int`;
    const lastReadAt = sql<Date>`max(${schema.readingSessions.endedAt})`;
    return this.db
      .select({
        bookId: schema.readingSessions.bookId,
        title: schema.bookMetadata.title,
        readingSeconds,
        lastReadAt,
        status: schema.userBookStatus.status,
      })
      .from(schema.readingSessions)
      .leftJoin(schema.bookMetadata, eq(schema.bookMetadata.bookId, schema.readingSessions.bookId))
      .leftJoin(schema.userBookStatus, and(eq(schema.userBookStatus.bookId, schema.readingSessions.bookId), eq(schema.userBookStatus.userId, userId)))
      .where(and(eq(schema.readingSessions.userId, userId), gte(schema.readingSessions.startedAt, since)))
      .groupBy(schema.readingSessions.bookId, schema.bookMetadata.title, schema.userBookStatus.status)
      .orderBy(desc(order === 'reading' ? readingSeconds : lastReadAt))
      .limit(10);
  }

  private since(days: number): Date {
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - (days - 1));
    return since;
  }

  private searchPattern(search?: string): string | undefined {
    const value = search?.trim();
    return value ? `%${value.replace(/[\\%_]/g, '\\$&')}%` : undefined;
  }
}
