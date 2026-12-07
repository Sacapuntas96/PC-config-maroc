import { list } from "@vercel/blob";
import { NextResponse, NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const category = request.nextUrl.searchParams.get("category") || "";

  const { blobs } = await list({ prefix: "products/" });

  let selected_blob;

  for (const blob of blobs) {
    if (blob.pathname == "products/" + category + "_data.json") {
      selected_blob = blob;
    }
  }
  if (selected_blob) {
    const response = await fetch(selected_blob.url);
    const results = await response.json();
    return NextResponse.json(results);
  }
  else{
    return NextResponse.json([])
  }

  
}
