declare module 'mapshaper' {
  const mapshaper: {
    /** Runs mapshaper CLI commands on in-memory inputs; resolves to output files by name. */
    applyCommands(
      commands: string,
      input: Record<string, unknown>,
    ): Promise<Record<string, string>>;
  };
  export default mapshaper;
}
