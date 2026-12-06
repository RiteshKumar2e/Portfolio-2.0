/* Values worked out from data.ts. You do not need to edit this file. */
import { profile, resumes, type ResumeKind } from "./data";

const handle = (url: string) => url.replace(/\/+$/, "").split("/").pop() ?? url;

export const linkedinHandle = "in/" + handle(profile.links.linkedin);
export const githubHandle = handle(profile.links.github);
export const resumeFile = `${profile.name.trim().replace(/\s+/g, "-")}-Resume.pdf`;
/** File name for one of the two résumés, e.g. "Ritesh-Kumar-Resume-ML.pdf". */
export const resumeFileFor = (kind: ResumeKind) => `${profile.name.trim().replace(/\s+/g, "-")}-Resume-${resumes[kind].label}.pdf`;
export const city = profile.location.split(",")[0];
