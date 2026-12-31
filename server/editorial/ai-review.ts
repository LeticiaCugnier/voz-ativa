import { z } from "zod";
export const AI_REVIEW_MODEL = process.env.AI_MODEL ?? "gemini-3.5-flash-lite";
const schema=z.object({title:z.string().max(220),subtitle:z.string().max(300),summary:z.string().max(500),body:z.string().max(15000),changes:z.array(z.string()).max(8),factualUncertainties:z.array(z.string()).max(8)});
export type ArticleSuggestion=z.infer<typeof schema>;
export type ArticleTextInput={title:string;subtitle:string;summary:string;body:string};
export async function generateArticleSuggestions(input:ArticleTextInput){
 const key=process.env.AI_API_KEY??process.env.GEMINI_API_KEY??""; if(!key) throw new Error("AI_API_KEY nao configurada");
 const prompt=`Voce corrige titulo e texto de jornalismo local em portugues. Preserve fatos, nomes e numeros. Responda SOMENTE JSON valido com title, subtitle, summary, body, changes (lista), factualUncertainties (lista).\n${JSON.stringify(input)}`;
 const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${AI_REVIEW_MODEL}:generateContent`,{method:"POST",headers:{"content-type":"application/json","x-goog-api-key":key},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json"}})});
 if(!r.ok) throw new Error(`Gemini ${r.status}: ${await r.text()}`);
 const data:any=await r.json(); const text=data.candidates?.[0]?.content?.parts?.map((p:any)=>p.text??"").join("")??"";
 const parsed=schema.parse(JSON.parse(text)); return {model:AI_REVIEW_MODEL,suggestions:parsed};
}
