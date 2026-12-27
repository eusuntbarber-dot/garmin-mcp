import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import { ig, InstagramError, type Params } from "./instagram";

export type PostType = "IMAGE" | "CAROUSEL" | "REEL" | "STORY";
export interface MediaItem {
  url: string;
  kind: "image" | "video";
  altText?: string;
}
export interface PostInput {
  type: PostType;
  caption?: string;
  media: MediaItem[];
  collaborators?: string[];
  coverUrl?: string;
  trialReel?: boolean;
}
export interface Post extends PostInput {
  id: string;
  status: "draft" | "scheduled" | "publishing" | "published" | "failed" | "cancelled";
  createdAt: number;
  publishAt?: number;
  error?: string;
  mediaId?: string;
  permalink?: string;
  // Progress, saved after every step so a restart continues where it stopped.
  children?: string[];
  container?: string;
  publishSent?: boolean;
  startedAt?: number;
  failures?: number;
  nextAt?: number;
}
export interface Upload {
  id: string;
  expires: number;
  files: Record<number, MediaItem>;
}

const POLL_IMAGE_MS = 5_000;
const POLL_VIDEO_MS = 30_000;
const GIVE_UP_MS = 20 * 60_000;
const MAX_FAILURES = 3;
export const UPLOAD_TTL_MS = 60 * 60_000;

const randomId = () => crypto.randomUUID().replace(/-/g, "");

/** One instance holds everything: drafts, upload links and the schedule. Its alarm does the publishing. */
export class Studio extends DurableObject<Env> {
  private get store() {
    return this.ctx.storage;
  }

  // ---- uploads ----

  async createUpload(): Promise<Upload> {
    for (const [key, u] of await this.store.list<Upload>({ prefix: "upload:" })) {
      // Keep finished uploads for a day so a draft can still be made from them.
      if (u.expires + 24 * 3600_000 < Date.now()) await this.store.delete(key);
    }
    const upload: Upload = { id: randomId() + randomId(), expires: Date.now() + UPLOAD_TTL_MS, files: {} };
    await this.store.put(`upload:${upload.id}`, upload);
    return upload;
  }

  async getUpload(id: string): Promise<Upload | null> {
    return (await this.store.get<Upload>(`upload:${id}`)) ?? null;
  }

  async addFile(id: string, position: number, item: MediaItem): Promise<boolean> {
    const upload = await this.getUpload(id);
    if (!upload || upload.expires < Date.now()) return false;
    upload.files[position] = item;
    await this.store.put(`upload:${id}`, upload);
    return true;
  }

  // ---- posts ----

  async createDraft(input: PostInput): Promise<Post> {
    const post: Post = { ...input, id: randomId().slice(0, 12), status: "draft", createdAt: Date.now() };
    await this.save(post);
    return post;
  }

  async getPost(id: string): Promise<Post | null> {
    return (await this.store.get<Post>(`post:${id}`)) ?? null;
  }

  async listPosts(): Promise<Post[]> {
    const all = [...(await this.store.list<Post>({ prefix: "post:" })).values()];
    return all.sort((a, b) => (b.publishAt ?? b.createdAt) - (a.publishAt ?? a.createdAt));
  }

  /** Publish at a time, or now if no time is given. Returns null if the post can't be scheduled. */
  async schedule(id: string, publishAt?: number): Promise<Post | null> {
    const post = await this.getPost(id);
    if (!post || (post.status !== "draft" && post.status !== "scheduled")) return null;
    post.status = "scheduled";
    post.publishAt = post.nextAt = publishAt ?? Date.now();
    await this.save(post);
    await this.setNextAlarm();
    return post;
  }

  async cancel(id: string): Promise<Post | null> {
    const post = await this.getPost(id);
    if (!post || (post.status !== "draft" && post.status !== "scheduled")) return null;
    post.status = "cancelled";
    post.nextAt = undefined;
    await this.save(post);
    await this.setNextAlarm();
    return post;
  }

  private save(post: Post) {
    return this.store.put(`post:${post.id}`, post);
  }

  private async setNextAlarm() {
    const times = (await this.listPosts()).flatMap((p) => (p.nextAt === undefined ? [] : [p.nextAt]));
    if (times.length) await this.store.setAlarm(Math.max(Math.min(...times), Date.now()));
    else await this.store.deleteAlarm();
  }

  override async alarm(): Promise<void> {
    for (const due of await this.listPosts()) {
      if (due.nextAt === undefined || due.nextAt > Date.now()) continue;
      // Read again: it may have been cancelled or moved while an earlier post was being handled.
      const post = await this.getPost(due.id);
      if (!post || post.nextAt === undefined || post.nextAt > Date.now()) continue;
      if (post.status === "scheduled") {
        post.status = "publishing";
        post.startedAt = Date.now();
        await this.save(post);
      }
      try {
        await this.advance(post);
      } catch (err) {
        this.handleFailure(post, err);
      }
      await this.save(post);
    }
    await this.setNextAlarm();
  }

  private handleFailure(post: Post, err: unknown) {
    const message = (err as Error)?.message ?? String(err);
    post.failures = (post.failures ?? 0) + 1;
    // After media_publish was sent the outcome is unknown, so always come back and ask Instagram.
    const retry = post.publishSent || (err instanceof InstagramError && err.transient);
    post.error = message;
    if (retry && post.failures <= MAX_FAILURES) {
      post.nextAt = Date.now() + 30_000 * post.failures;
      return;
    }
    post.status = "failed";
    post.nextAt = undefined;
    if (post.publishSent) post.error = `Check Instagram before trying again: the post may already be live. ${message}`;
  }

  /** Move one post forward as far as it will go. Leaves nextAt set if Instagram is still processing. */
  private async advance(post: Post): Promise<void> {
    if (!post.container) {
      if (post.type === "CAROUSEL") {
        post.children ??= [];
        for (const item of post.media.slice(post.children.length)) {
          post.children.push(await this.createContainer({ ...this.mediaParams(item, "CAROUSEL"), is_carousel_item: true }));
          await this.save(post);
        }
        for (const child of post.children) if (!(await this.isReady(post, child))) return;
        post.container = await this.createContainer({
          media_type: "CAROUSEL",
          children: post.children.join(","),
          ...this.postParams(post),
        });
      } else {
        post.container = await this.createContainer({ ...this.mediaParams(post.media[0]!, post.type), ...this.postParams(post) });
      }
      await this.save(post);
    }

    const { status_code } = await ig<{ status_code: string }>(this.env, "GET", post.container, { fields: "status_code" });
    if (status_code === "PUBLISHED") return this.finish(post); // an earlier attempt went through
    if (!(await this.isReady(post, post.container, status_code))) return;

    // Send media_publish at most once. If its answer was lost, only keep asking whether it went through:
    // a post that needs a manual check is better than the same post twice.
    if (post.publishSent) throw new InstagramError(0, "No confirmation from Instagram that the post was published.", true);
    post.publishSent = true;
    await this.save(post);
    let id: string;
    try {
      ({ id } = await ig<{ id: string }>(this.env, "POST", "me/media_publish", { creation_id: post.container }));
    } catch (err) {
      // A clear refusal means nothing was published.
      if (err instanceof InstagramError && !err.transient && err.status >= 400 && err.status < 500) post.publishSent = false;
      throw err;
    }
    post.mediaId = id;
    await this.finish(post);
  }

  private async finish(post: Post) {
    post.status = "published";
    post.nextAt = undefined;
    post.error = undefined;
    if (!post.mediaId) return;
    try {
      post.permalink = (await ig<{ permalink: string }>(this.env, "GET", post.mediaId, { fields: "permalink" })).permalink;
    } catch {
      // The post is live; only its link is missing.
    }
  }

  private async createContainer(params: Params): Promise<string> {
    return (await ig<{ id: string }>(this.env, "POST", "me/media", params)).id;
  }

  private async isReady(post: Post, container: string, known?: string): Promise<boolean> {
    const status = known ?? (await ig<{ status_code: string }>(this.env, "GET", container, { fields: "status_code" })).status_code;
    if (status === "FINISHED") return true;
    if (status !== "IN_PROGRESS") throw new InstagramError(400, `Instagram could not process the media (${status}).`);
    if (Date.now() - post.startedAt! > GIVE_UP_MS) throw new InstagramError(504, "Instagram took too long to process the media.");
    post.nextAt = Date.now() + (post.media.some((m) => m.kind === "video") ? POLL_VIDEO_MS : POLL_IMAGE_MS);
    return false;
  }

  private mediaParams(item: MediaItem, type: PostType): Params {
    const params: Params = item.kind === "video" ? { video_url: item.url } : { image_url: item.url, alt_text: item.altText };
    if (type === "REEL") params.media_type = "REELS";
    else if (type === "STORY") params.media_type = "STORIES";
    else if (item.kind === "video") params.media_type = "VIDEO";
    return params;
  }

  private postParams(post: Post): Params {
    if (post.type === "STORY") return {};
    return {
      caption: post.caption,
      collaborators: post.collaborators?.length ? JSON.stringify(post.collaborators) : undefined,
      cover_url: post.coverUrl,
      trial_params: post.trialReel ? JSON.stringify({ graduation_strategy: "MANUAL" }) : undefined,
    };
  }
}

export const studio = (env: Env) => env.STUDIO.get(env.STUDIO.idFromName("main"));
