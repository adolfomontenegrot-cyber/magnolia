"use server";
import { redirect } from "next/navigation";
import { answerReplacement } from "@/lib/replacements";

export async function respond(token: string, answer: "si" | "no") {
  const r = await answerReplacement(token, answer);
  redirect(`/reemplazo/${token}?r=${r}`);
}
