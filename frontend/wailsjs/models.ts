export namespace main {
  export interface FileContent {
    Path: string;
    Content: string;
    LineEnd: string;
    Size: number;
    ModTime: number;
    IsBinary: boolean;
    ReadOnly: boolean;
  }

  export interface FileMeta {
    Size: number;
    ModTime: number;
    IsBinary: boolean;
    Exists: boolean;
  }

  export interface FileNode {
    Name: string;
    Path: string;
    IsDir: boolean;
  }

  export interface SearchFileResult {
    Path: string;
    RelPath: string;
    Hits: SearchHit[];
  }

  export interface SearchHit {
    Line: number;
    Col: number;
    Text: string;
    MatchStart: number;
    MatchLen: number;
  }

  export interface SearchResult {
    Files: SearchFileResult[];
    Total: number;
    Truncated: boolean;
  }

  export interface WriteRequest {
    Path: string;
    Content: string;
    LineEnd: string;
    NoTrailing: boolean;
  }
}
