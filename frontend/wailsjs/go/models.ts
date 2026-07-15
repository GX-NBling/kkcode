export namespace main {
	
	export class FileContent {
	    Path: string;
	    Content: string;
	    LineEnd: string;
	    Size: number;
	    ModTime: number;
	    IsBinary: boolean;
	    ReadOnly: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FileContent(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Path = source["Path"];
	        this.Content = source["Content"];
	        this.LineEnd = source["LineEnd"];
	        this.Size = source["Size"];
	        this.ModTime = source["ModTime"];
	        this.IsBinary = source["IsBinary"];
	        this.ReadOnly = source["ReadOnly"];
	    }
	}
	export class FileMeta {
	    Size: number;
	    ModTime: number;
	    IsBinary: boolean;
	    Exists: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FileMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Size = source["Size"];
	        this.ModTime = source["ModTime"];
	        this.IsBinary = source["IsBinary"];
	        this.Exists = source["Exists"];
	    }
	}
	export class FileNode {
	    Name: string;
	    Path: string;
	    IsDir: boolean;
	
	    static createFrom(source: any = {}) {
	        return new FileNode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Name = source["Name"];
	        this.Path = source["Path"];
	        this.IsDir = source["IsDir"];
	    }
	}
	export class SearchHit {
	    Line: number;
	    Col: number;
	    Text: string;
	    MatchStart: number;
	    MatchLen: number;
	
	    static createFrom(source: any = {}) {
	        return new SearchHit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Line = source["Line"];
	        this.Col = source["Col"];
	        this.Text = source["Text"];
	        this.MatchStart = source["MatchStart"];
	        this.MatchLen = source["MatchLen"];
	    }
	}
	export class SearchFileResult {
	    Path: string;
	    RelPath: string;
	    Hits: SearchHit[];
	
	    static createFrom(source: any = {}) {
	        return new SearchFileResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Path = source["Path"];
	        this.RelPath = source["RelPath"];
	        this.Hits = this.convertValues(source["Hits"], SearchHit);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SearchResult {
	    Files: SearchFileResult[];
	    Total: number;
	    Truncated: boolean;
	
	    static createFrom(source: any = {}) {
	        return new SearchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Files = this.convertValues(source["Files"], SearchFileResult);
	        this.Total = source["Total"];
	        this.Truncated = source["Truncated"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class WriteRequest {
	    Path: string;
	    Content: string;
	    LineEnd: string;
	    NoTrailing: boolean;
	
	    static createFrom(source: any = {}) {
	        return new WriteRequest(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Path = source["Path"];
	        this.Content = source["Content"];
	        this.LineEnd = source["LineEnd"];
	        this.NoTrailing = source["NoTrailing"];
	    }
	}

}

