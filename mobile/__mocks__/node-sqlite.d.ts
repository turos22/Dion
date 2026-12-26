declare module "node:sqlite" {
  type Valor = string | number | bigint | null;
  export class DatabaseSync {
    constructor(caminho: string);
    exec(sql: string): void;
    close(): void;
    prepare(sql: string): {
      run(...p: Valor[]): { lastInsertRowid: number | bigint; changes: number | bigint };
      all(...p: Valor[]): unknown[];
      get(...p: Valor[]): unknown;
    };
  }
}
