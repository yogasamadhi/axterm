_axterm_pi_extension=${BASH_SOURCE[0]%/*}/extension.mjs

function pi {
  case ${1-} in
    install|remove|list|update|uninstall|auth|config|mcp)
      command pi "$@"
      ;;
    *)
      command pi --extension "$_axterm_pi_extension" "$@"
      ;;
  esac
}
