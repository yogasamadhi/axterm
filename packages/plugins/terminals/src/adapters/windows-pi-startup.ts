export const windowsPiStartup = `function global:pi {
    $entry = Get-Command pi -CommandType Application,ExternalScript -ErrorAction Stop |
        Select-Object -First 1
    if ($args.Count -gt 0 -and $args[0] -in @('install','remove','list','update','uninstall','auth','config','mcp')) {
        & $entry @args
    } else {
        & $entry --extension (Join-Path $PSHOME '../terminal-pi/extension.mjs') @args
    }
}`;
