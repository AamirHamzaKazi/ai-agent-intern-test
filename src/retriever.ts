import fs from 'fs';
import path from 'path';

export interface DocMetadata {
  document_id: string;
  title: string;
  status: string;
  effective_date?: string;
  last_reviewed?: string;
  audience?: string;
  policy_authority?: string;
  supersedes?: string;
  superseded_by?: string;
  [key: string]: any;
}

export interface Chunk {
  file: string;
  docId: string;
  docTitle: string;
  heading: string;
  text: string;
  tokens: string[];
  metadata: DocMetadata;
}

// Simple stop words
const STOP_WORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'arent', 'as', 'at',
  'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'cant', 'cannot', 'could',
  'did', 'didnt', 'do', 'does', 'doesnt', 'doing', 'dont', 'down', 'during', 'each', 'few', 'for', 'from', 'further',
  'had', 'hadnt', 'has', 'hasnt', 'have', 'havent', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself',
  'his', 'how', 'i', 'if', 'in', 'into', 'is', 'isnt', 'it', 'its', 'itself', 'more', 'most', 'mustnt', 'my', 'myself',
  'no', 'nor', 'not', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out',
  'over', 'own', 'same', 'shant', 'she', 'should', 'shouldnt', 'so', 'some', 'such', 'than', 'that', 'the', 'their',
  'theirs', 'them', 'themselves', 'then', 'there', 'theres', 'these', 'they', 'this', 'those', 'through', 'to', 'too',
  'under', 'until', 'up', 'very', 'was', 'wasnt', 'we', 'were', 'werent', 'what', 'when', 'wherestast', 'where', 'which',
  'while', 'who', 'whom', 'why', 'with', 'wont', 'would', 'wouldnt', 'you', 'your', 'yours', 'yourself', 'yourselves'
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .split(/[\s_-]+/)
    .filter(token => token.length > 0 && !STOP_WORDS.has(token))
    .map(token => {
      // Simple stemming for plurals and basic suffixes
      if (token.endsWith('s') && !token.endsWith('ss') && token.length > 3) {
        return token.slice(0, -1);
      }
      if (token.endsWith('ing') && token.length > 4) {
        return token.slice(0, -3);
      }
      if (token.endsWith('ed') && token.length > 4) {
        return token.slice(0, -2);
      }
      if (token.endsWith('ly') && token.length > 4) {
        return token.slice(0, -2);
      }
      return token;
    });
}

export class KnowledgeIndex {
  private chunks: Chunk[] = [];
  private avgDocLength: number = 0;
  private idf: Map<string, number> = new Map();
  private k1: number = 1.2;
  private b: number = 0.75;

  constructor(private kbPath: string) {
    this.buildIndex();
  }

  private buildIndex() {
    const files = fs.readdirSync(this.kbPath).filter(f => f.endsWith('.md'));
    const allChunks: Chunk[] = [];

    for (const file of files) {
      const fullPath = path.join(this.kbPath, file);
      const content = fs.readFileSync(fullPath, 'utf-8');
      
      // Parse front matter
      const fmMatch = content.match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n([\s\S]*)$/);
      if (!fmMatch) continue;

      const fmText = fmMatch[1];
      const bodyText = fmMatch[2];

      const metadata: DocMetadata = { document_id: '', title: '', status: '' };
      fmText.split(/\r?\n/).forEach(line => {
        const idx = line.indexOf(':');
        if (idx > -1) {
          const k = line.substring(0, idx).trim();
          const v = line.substring(idx + 1).replace(/^['"]|['"]$/g, '').trim();
          metadata[k] = v;
        }
      });

      // Split body by sections (headings starting with ##)
      const sections = bodyText.split(/\r?\n(?=##\s+)/);
      let docMainHeading = metadata.title || '';

      // Find first main `#` heading inside body if metadata title is empty
      const mainHMatch = bodyText.match(/^#\s+(.+)$/m);
      if (mainHMatch && !docMainHeading) {
        docMainHeading = mainHMatch[1].trim();
      }

      sections.forEach(sec => {
        const lines = sec.split(/\r?\n/);
        let heading = '';
        let textLines = [];

        for (const line of lines) {
          if (line.startsWith('## ')) {
            heading = line.substring(3).trim();
          } else if (!line.startsWith('# ')) {
            textLines.push(line);
          }
        }

        const text = textLines.join('\n').trim();
        if (text.length === 0) return;

        const combinedTextForTokens = `${docMainHeading} ${heading} ${text}`;
        const tokens = tokenize(combinedTextForTokens);

        allChunks.push({
          file,
          docId: metadata.document_id,
          docTitle: docMainHeading,
          heading,
          text,
          tokens,
          metadata
        });
      });
    }

    this.chunks = allChunks;

    // Calculate average doc length
    let totalLen = 0;
    this.chunks.forEach(c => totalLen += c.tokens.length);
    this.avgDocLength = this.chunks.length > 0 ? totalLen / this.chunks.length : 0;

    // Calculate IDF for each term
    const docFreqs: Map<string, number> = new Map();
    this.chunks.forEach(c => {
      const uniqueTokens = new Set(c.tokens);
      uniqueTokens.forEach(t => {
        docFreqs.set(t, (docFreqs.get(t) || 0) + 1);
      });
    });

    const N = this.chunks.length;
    docFreqs.forEach((df, term) => {
      const val = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      this.idf.set(term, val);
    });
  }

  /**
   * Retrieve relevant chunks for a given query and boost active official policy documents
   */
  public search(query: string, limit: number = 3): { chunk: Chunk; score: number }[] {
    const qTokens = tokenize(query);
    if (qTokens.length === 0) return [];

    const scored: { chunk: Chunk; score: number }[] = [];

    // Check if the query specifically refers to legacy/migration documents
    const queryLower = query.toLowerCase();
    const wantsLegacy = queryLower.includes('legacy') || queryLower.includes('superseded') || queryLower.includes('old') || queryLower.includes('historical');
    const wantsMigration = queryLower.includes('migration') || queryLower.includes('scratchpad') || queryLower.includes('draft') || queryLower.includes('vendor');

    for (const chunk of this.chunks) {
      let score = 0;

      // Calculate term frequency mapping
      const termFreqs: Map<string, number> = new Map();
      chunk.tokens.forEach(t => termFreqs.set(t, (termFreqs.get(t) || 0) + 1));

      for (const qt of qTokens) {
        const idfVal = this.idf.get(qt) || 0;
        const tf = termFreqs.get(qt) || 0;
        if (tf === 0) continue;

        const num = tf * (this.k1 + 1);
        const den = tf + this.k1 * (1 - this.b + this.b * (chunk.tokens.length / this.avgDocLength));
        score += idfVal * (num / den);
      }

      if (score === 0) continue;

      // Metadata boost/de-boost logic
      const status = chunk.metadata.status || 'active';
      const authority = chunk.metadata.policy_authority || 'official';

      // 1. Authoritative active documents get normal boost
      if (status === 'active' && authority === 'official') {
        score *= 1.5;
      }
      
      // 2. Legacy/superseded documents get de-boosted unless explicitly requested
      if (status === 'superseded') {
        if (wantsLegacy) {
          score *= 0.8; // Allow lookup if user asks for it
        } else {
          score *= 0.01; // Severely de-boost for normal queries
        }
      }

      // 3. Draft/unapproved documents get de-boosted unless explicitly requested
      if (status === 'draft' || authority === 'none') {
        if (wantsMigration) {
          score *= 0.8; // Allow lookup if user asks for it
        } else {
          score *= 0.01; // Severely de-boost for normal queries
        }
      }

      // Query expansion boost: If heading or title contains query terms, boost it!
      const titleLower = chunk.docTitle.toLowerCase();
      const headingLower = chunk.heading.toLowerCase();
      qTokens.forEach(qt => {
        if (titleLower.includes(qt)) score += 0.5;
        if (headingLower.includes(qt)) score += 1.0;
      });

      scored.push({ chunk, score });
    }

    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }
}
