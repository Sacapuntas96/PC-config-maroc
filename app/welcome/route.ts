import { NextResponse } from "next/server";
import {get} from "@vercel/global-config"

export async function GET(){
    const greeting = await get('greeting')
    return NextResponse.json({greeting})
}