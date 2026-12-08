// Type-only projection of DecidingPath from @gotgenes/pi-permission-system 43.0.0.
declare module '@gotgenes/pi-permission-system' {
  export interface DecidingPath {
    readonly path: string;
    readonly effect: 'read' | 'write' | 'unproven';
    readonly effectSource:
      'syntax' | 'core' | 'declared-global' | 'declared-project' | 'retracted' | 'unproven';
  }
}
