import { getStore } from "@netlify/blobs";

export default async (req, context) => {
  const store = getStore("mhi");

  if (req.method === "GET") {
    const val = await store.get("state");
    return new Response(val || "", { status: 200, headers: { "content-type": "text/plain" } });
  }

  if (req.method === "POST") {
    if (req.headers.get("x-edit-token") !== Netlify.env.get("EDIT_TOKEN")) {
      return new Response("forbidden", { status: 403 });
    }
    const body = await req.text();
    if (!body || body.length > 2000 || body.slice(0, 3) !== "MHI") {
      return new Response("bad body", { status: 400 });
    }
    await store.set("state", body);
    return new Response("ok", { status: 200 });
  }

  return new Response("method not allowed", { status: 405 });
};

export const config = { path: "/api/sync" };
