export const cx = (...names: string[]) =>
  names
    .flatMap((value) =>
      value
        .split(/\s+/)
        .filter(Boolean)
        .map((name) => name + ' ' + `ax-terminals-tools-${name}`),
    )
    .join(' ');
