import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  startServerTests,
  stopServerTests,
  handle,
  request,
  token,
} from "./test-helpers";

beforeAll(startServerTests);
afterAll(stopServerTests);

describe("recipe photos", () => {
  const images = {
    png: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAwAAAAMCAYAAABWdVznAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAAYSURBVCiRY7SsSPjPQAJgIkXxqIaRpAEA1JMCKMiGbhUAAAAASUVORK5CYII=",
      "base64",
    ),
    jpeg: Buffer.from(
      "/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAAMAAwDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCXgAl7/9k=",
      "base64",
    ),
    webp: Buffer.from(
      "UklGRhQCAABXRUJQVlA4WAoAAAAgAAAACwAACwAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDggJgAAAFABAJ0BKgwADAAAgA4lmAAEAAAA/vW4H//6yv//mV//8yv+HgAA",
      "base64",
    ),
  };
  const path = "/api/recipe-images";
  const recipe = (name: string, imageId?: string) => ({
    name,
    imageId,
    ingredients: [{ name: "番茄", amount: "2个" }],
    steps: ["切开"],
  });
  async function upload(image: Buffer, type: string, authToken = token) {
    return handle(
      new Request(`http://localhost${path}`, {
        method: "POST",
        headers: {
          "Content-Type": type,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: image,
      }),
    );
  }
  const get = (url: string) => handle(new Request(`http://localhost${url}`));

  test("requires authentication, rejects non-images and enforces a streamed 300 KB limit", async () => {
    expect((await upload(images.png, "image/png", "")).status).toBe(401);
    for (const type of ["image/png", "image/svg+xml", "text/html"]) {
      expect(
        (
          await upload(
            Buffer.from("<svg><script>alert(1)</script></svg>"),
            type,
          )
        ).status,
      ).toBe(415);
    }
    expect(
      (await upload(Buffer.alloc(300 * 1024 + 1), "image/png")).status,
    ).toBe(413);
    const body = new FormData();
    body.append(
      "file",
      new Blob([Buffer.alloc(300 * 1024 + 1)], { type: "image/png" }),
      "huge.png",
    );
    expect(
      (
        await handle(
          new Request(`http://localhost${path}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body,
          }),
        )
      ).status,
    ).toBe(413);
  });

  test("round-trips real WebP/JPEG/PNG with a strict binary response and multipart support", async () => {
    for (const [format, data] of Object.entries(images)) {
      const mime = `image/${format}`;
      const body = new FormData();
      body.append(
        "file",
        new Blob([data], { type: "application/octet-stream" }),
        `photo.${format}`,
      );
      const uploadResponse =
        format === "png"
          ? await handle(
              new Request(`http://localhost${path}`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
                body,
              }),
            )
          : await upload(data, mime);
      expect(uploadResponse.status).toBe(200);
      const { id, url, size, uploadedAt } = await uploadResponse.json();
      expect(id).toMatch(/^[a-f0-9]{32}$/);
      expect(url).toBe(`${path}/${id}`);
      expect(size).toBe(data.length);
      expect(new Date(uploadedAt).toISOString()).toBe(uploadedAt);
      const image = await get(url);
      expect(image.status).toBe(200);
      expect(image.headers.get("content-type")).toBe(mime);
      expect(image.headers.get("x-content-type-options")).toBe("nosniff");
      expect(image.headers.get("content-security-policy")).toBe(
        "default-src 'none'; sandbox",
      );
      expect(image.headers.get("cache-control")).toBe("no-store");
      expect(Buffer.from(await image.arrayBuffer()).equals(data)).toBe(true);
    }
    expect((await get(`${path}/invalid`)).status).toBe(404);
  });

  test("validates references, shares photos across both sync paths and prunes only unreferenced images", async () => {
    const actor = await request(
      "/api/auth/register",
      "POST",
      { username: "照片同步成员", password: "test1234" },
      "",
    );
    const owner = actor.data.token;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "照片同步家庭" },
      owner,
    );
    const scope = `?scope=family&familyId=${family.data.id}`;
    const old = await (await upload(images.png, "image/png", owner)).json();
    const replacement = await (
      await upload(images.webp, "image/webp", owner)
    ).json();
    const third = await (await upload(images.jpeg, "image/jpeg", owner)).json();
    const name = "照片试验番茄";
    expect(
      (
        await request(
          "/api/recipes",
          "POST",
          recipe(name, "0".repeat(32)),
          owner,
        )
      ).status,
    ).toBe(400);
    expect(
      (await request("/api/recipes", "POST", recipe(name, "<svg>"), owner))
        .status,
    ).toBe(400);
    const created = await request(
      "/api/recipes",
      "POST",
      recipe(name, old.id),
      owner,
    );
    expect(created.status).toBe(200);
    const personalPath = `/api/recipes/${created.data.id}`;
    expect(
      (await request(personalPath, "PUT", recipe(name, "0".repeat(32)), owner))
        .status,
    ).toBe(400);
    expect((await get(old.url)).status).toBe(200);
    expect(
      (await request(personalPath, "PUT", recipe(name), owner)).status,
    ).toBe(200);
    expect(
      (await request("/api/recipes", "GET", undefined, owner)).data[0],
    ).toMatchObject({ imageId: old.id, imageUrl: old.url });
    const copy = await request(
      `${personalPath}/sync`,
      "POST",
      { to: "family" },
      owner,
    );
    expect(copy.status).toBe(200);
    const familyPath = `/api/recipes/${copy.data.id}${scope}`;
    expect(
      (await request(`/api/recipes${scope}`, "GET", undefined, owner)).data[0]
        .imageId,
    ).toBe(old.id);
    expect(
      (await request(personalPath, "PUT", recipe(name, replacement.id), owner))
        .status,
    ).toBe(200);
    expect((await get(old.url)).status).toBe(200);
    expect(
      (
        await request(
          "/api/sync-all",
          "POST",
          { from: "personal", to: "family" },
          owner,
        )
      ).status,
    ).toBe(200);
    expect(
      (await request(`/api/recipes${scope}`, "GET", undefined, owner)).data[0]
        .imageId,
    ).toBe(replacement.id);
    expect((await get(old.url)).status).toBe(404);
    expect(
      (await request(familyPath, "PUT", recipe(name, third.id), owner)).status,
    ).toBe(200);
    expect(
      (
        await request(
          "/api/sync-all",
          "POST",
          { from: "family", to: "personal" },
          owner,
        )
      ).status,
    ).toBe(200);
    expect((await get(replacement.url)).status).toBe(404);
    expect((await request(familyPath, "DELETE", undefined, owner)).status).toBe(
      200,
    );
    expect((await get(third.url)).status).toBe(200);
    expect(
      (await request(personalPath, "PUT", recipe(name, ""), owner)).status,
    ).toBe(200);
    expect((await get(third.url)).status).toBe(404);
    const final = await (await upload(images.png, "image/png", owner)).json();
    expect(
      (await request(personalPath, "PUT", recipe(name, final.id), owner))
        .status,
    ).toBe(200);
    expect(
      (await request(personalPath, "DELETE", undefined, owner)).status,
    ).toBe(200);
    expect((await get(final.url)).status).toBe(404);
  });

  test("import keeps existing image IDs and drops invalid references, member deletion reclaims private images", async () => {
    const actor = await request(
      "/api/auth/register",
      "POST",
      { username: "照片导入成员", password: "test1234" },
      "",
    );
    const photo = await (await upload(images.jpeg, "image/jpeg")).json();
    const owner = actor.data.token;
    const imported = await request(
      "/api/import",
      "POST",
      {
        recipes: [
          {
            ...recipe("有图"),
            id: "recipe-import-with-photo",
            image_id: photo.id,
          },
          {
            ...recipe("无图", "0".repeat(32)),
            id: "recipe-import-without-photo",
          },
        ],
        inventory: [],
      },
      owner,
    );
    expect(imported.status).toBe(200);
    const recipes = (await request("/api/recipes", "GET", undefined, owner))
      .data;
    expect(recipes.find((item: any) => item.name === "有图").imageUrl).toBe(
      photo.url,
    );
    expect(recipes.find((item: any) => item.name === "无图").imageUrl).toBe("");
    expect(
      (
        await request("/api/admin/users/delete", "POST", {
          userIds: [actor.data.user.id],
        })
      ).status,
    ).toBe(200);
    expect((await get(photo.url)).status).toBe(404);
  });

  test("expires abandoned staging uploads without deleting referenced images", async () => {
    const { db } = await import("../database");
    const { expireUnusedUploads } = await import("../recipe-images");
    const abandoned = await (await upload(images.png, "image/png")).json();
    const attached = await (await upload(images.png, "image/png")).json();
    const pending = await (await upload(images.png, "image/png")).json();
    const saved = await request(
      "/api/recipes",
      "POST",
      recipe("检查旧照片", attached.id),
    );
    db.query(
      "UPDATE recipe_images SET created_at = datetime('now', '-2 days') WHERE id IN (?, ?)",
    ).run(abandoned.id, attached.id);
    expireUnusedUploads(db);
    expect((await get(abandoned.url)).status).toBe(404);
    expect((await get(attached.url)).status).toBe(200);
    expect((await get(pending.url)).status).toBe(200);
    await request(`/api/recipes/${saved.data.id}`, "DELETE");
  });

  async function photos(count: number, owner = token) {
    return Promise.all(
      Array.from({ length: count }, async () => {
        const response = await upload(images.png, "image/png", owner);
        expect(response.status).toBe(200);
        const { id, url, uploadedAt } = (await response.json()) as {
          id: string;
          url: string;
          uploadedAt: string;
        };
        return { id, url, uploadedAt };
      }),
    );
  }

  test("shallow upload keeps the latest three, promotes duplicates and deletes an unreferenced fourth", async () => {
    const [one, two, three, four] = await photos(4);
    const saved = await request("/api/recipes", "POST", recipe("照片自动轮换"));
    const route = `/api/recipes/${saved.data.id}`;
    for (const [index, image] of [one, two, three, four].entries()) {
      const response = await request(`${route}/images`, "POST", {
        imageId: image.id,
      });
      expect(response.status).toBe(200);
      expect(response.data.imageUrl).toBe(image.url);
      expect(response.data.images[0]).toEqual(image);
      expect(response.data.images).toHaveLength(Math.min(index + 1, 3));
    }
    const data = (await request("/api/recipes")).data.find(
      (item: any) => item.id === saved.data.id,
    );
    expect(data.images).toEqual([four, three, two]);
    expect(data.imageId).toBe(four.id);
    expect(data.imageUrl).toBe(four.url);
    expect((await get(one.url)).status).toBe(404);
    expect(
      (await request(`${route}/images`, "POST", { imageId: two.id })).data
        .images,
    ).toEqual([two, four, three]);
    expect((await request(`${route}/images/${two.id}`, "DELETE")).data).toEqual(
      {
        imageId: four.id,
        imageUrl: four.url,
        images: [four, three],
      },
    );
    expect((await get(two.url)).status).toBe(404);
    for (const item of [four, three]) {
      expect(
        (await request(`${route}/images/${item.id}`, "DELETE")).status,
      ).toBe(200);
      expect((await get(item.url)).status).toBe(404);
    }
    const empty = (await request("/api/recipes")).data.find(
      (item: any) => item.id === saved.data.id,
    );
    expect(empty).toMatchObject({ imageId: "", imageUrl: "", images: [] });
    await request(route, "DELETE");
  });

  test("normalizes legacy SQLite upload dates and preserves them across album mutations", async () => {
    const [one, two] = await photos(2);
    const { db } = await import("../database");
    db.query("UPDATE recipe_images SET created_at = ? WHERE id = ?").run(
      "2026-04-12 01:02:03",
      one.id,
    );
    const legacy = { ...one, uploadedAt: "2026-04-12T01:02:03.000Z" };
    const saved = await request(
      "/api/recipes",
      "POST",
      recipe("照片上传时间", one.id),
    );
    const route = `/api/recipes/${saved.data.id}`;
    const album = () =>
      request("/api/recipes").then(
        ({ data }) =>
          data.find((item: any) => item.id === saved.data.id).images,
      );
    expect(await album()).toEqual([legacy]);
    expect(
      (await request(`${route}/images`, "POST", { imageId: two.id })).data
        .images,
    ).toEqual([two, legacy]);
    expect(
      (await request(`${route}/images/${two.id}`, "DELETE")).data.images,
    ).toEqual([legacy]);
    expect(await album()).toEqual([legacy]);
    await request(route, "DELETE");
  });

  test("family synchronization retains a non-cover photo after personal eviction", async () => {
    const actor = await request(
      "/api/auth/register",
      "POST",
      { username: "照片相册家庭成员", password: "test1234" },
      "",
    );
    const owner = actor.data.token;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "照片相册家庭" },
      owner,
    );
    const scope = `?scope=family&familyId=${family.data.id}`;
    const [one, two, three, four] = await photos(4, owner);
    const saved = await request(
      "/api/recipes",
      "POST",
      {
        ...recipe("家庭副本保留相册历史"),
        imageIds: [three.id, two.id, one.id],
      },
      owner,
    );
    expect(saved.status).toBe(200);
    const route = `/api/recipes/${saved.data.id}`;
    const copy = await request(
      `${route}/sync`,
      "POST",
      { to: "family" },
      owner,
    );
    expect(copy.status).toBe(200);
    expect(
      (await request(`${route}/images`, "POST", { imageId: four.id }, owner))
        .data.images,
    ).toEqual([four, three, two]);
    expect(
      (await request(`/api/recipes${scope}`, "GET", undefined, owner)).data[0]
        .images,
    ).toEqual([three, two, one]);
    expect((await get(one.url)).status).toBe(200);
    expect(
      (
        await request(
          `/api/recipes/${copy.data.id}${scope}`,
          "DELETE",
          undefined,
          owner,
        )
      ).status,
    ).toBe(200);
    expect((await get(one.url)).status).toBe(404);
    expect((await request(route, "DELETE", undefined, owner)).status).toBe(200);
    for (const photo of [two, three, four])
      expect((await get(photo.url)).status).toBe(404);
  });

  test("shallow mutations require auth and access to the recipe within the selected scope", async () => {
    const actor = await request(
      "/api/auth/register",
      "POST",
      { username: "照片权限家庭账号", password: "test1234" },
      "",
    );
    const owner = actor.data.token;
    const family = await request(
      "/api/family/create",
      "POST",
      { name: "照片权限家庭" },
      owner,
    );
    const scope = `?scope=family&familyId=${family.data.id}`;
    const [photo, other] = await photos(2, owner);
    const saved = await request(
      `/api/recipes${scope}`,
      "POST",
      recipe("照片权限菜", photo.id),
      owner,
    );
    const route = `/api/recipes/${saved.data.id}/images`;
    for (const [path, method, body] of [
      [route, "POST", { imageId: other.id }],
      [`${route}/${photo.id}`, "DELETE", undefined],
    ] as const) {
      expect((await request(path, method, body, "")).status).toBe(401);
      expect((await request(path, method, body, owner)).status).toBe(404);
      expect((await request(path + scope, method, body, token)).status).toBe(
        409,
      );
    }
    expect(
      (await request(`${route}/${photo.id}/extra`, "DELETE", undefined, owner))
        .status,
    ).toBe(404);
    expect(
      (await request(`/api/recipes${scope}`, "GET", undefined, owner)).data[0]
        .images,
    ).toEqual([photo]);
    expect((await get(photo.url)).status).toBe(200);
  });

  test("PUT and import keep ordered albums and a legacy cover is still readable", async () => {
    const [one, two, three, four] = await photos(4);
    const name = "相册导入兼容";
    const saved = await request("/api/recipes", "POST", recipe(name, one.id));
    const route = `/api/recipes/${saved.data.id}`;
    const { db } = await import("../database");
    db.query("UPDATE recipes SET image_ids = '[]' WHERE id = ?").run(
      saved.data.id,
    );
    const getSaved = async () =>
      (await request("/api/recipes")).data.find(
        (item: any) => item.id === saved.data.id,
      );
    expect((await getSaved()).images).toEqual([one]);
    expect(
      (
        await request(route, "PUT", {
          ...recipe(name),
          imageIds: [one.id, two.id, three.id, four.id],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(route, "PUT", {
          ...recipe(name),
          imageIds: [three.id, two.id, one.id],
        })
      ).status,
    ).toBe(200);
    expect((await getSaved()).images).toEqual([three, two, one]);
    expect(
      (
        await request("/api/import", "POST", {
          recipes: [
            {
              ...recipe(name),
              id: saved.data.id,
              images: [four, two, { id: "0".repeat(32) }],
            },
          ],
          inventory: [],
        })
      ).status,
    ).toBe(200);
    expect((await getSaved()).images).toEqual([four, two]);
    expect((await get(one.url)).status).toBe(404);
    expect((await get(three.url)).status).toBe(404);
    await request(route, "DELETE");
  });
});
