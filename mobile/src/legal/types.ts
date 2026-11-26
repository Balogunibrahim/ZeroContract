export type Inline = { text: string; bold: boolean };
export type Block = { type: "paragraph"; parts: Inline[] } | { type: "list"; items: Inline[][] };
export type Policy = { updated: string; sections: { title: string; blocks: Block[] }[] };
