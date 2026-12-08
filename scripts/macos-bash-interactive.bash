# Sourced inside the packaged Bash PTY before the first displayed prompt.
[[ $- == *i* ]] || return

_axterm_bash_dir=${BASH_SOURCE[0]%/*}
_axterm_bash_cache=${AXTERM_HOME:?}/bash-interactive

if [[ -f $HOME/.bash_profile && -r $HOME/.bash_profile ]]; then
  builtin source "$HOME/.bash_profile"
fi
if [[ -f $HOME/.bashrc && -r $HOME/.bashrc ]]; then
  builtin source "$HOME/.bashrc"
fi

# User startup files can set SHELL and PATH. Keep child Bash launches in the bundle.
export SHELL=$BASH
if [[ ${PATH-} != "${BASH%/*}" && ${PATH-} != "${BASH%/*}:"* ]]; then
  export PATH="${BASH%/*}${PATH:+:$PATH}"
fi

(umask 077; /bin/mkdir -p -- "$_axterm_bash_cache") || return

# Bash started with /dev/null so the injected bootstrap stays out of user history.
HISTFILE=/dev/null
_axterm_bash_history=$_axterm_bash_cache/bash-history.txt
if [[ ! -e $_axterm_bash_history && ! -L $_axterm_bash_history ]]; then
  (umask 077; set -o noclobber; : > "$_axterm_bash_history") 2>/dev/null
fi
if [[ -f $_axterm_bash_history && ! -L $_axterm_bash_history && -O $_axterm_bash_history &&
      -r $_axterm_bash_history && -w $_axterm_bash_history ]] &&
   /bin/chmod 600 "$_axterm_bash_history"; then
  export -n HISTFILE
  HISTFILE=$_axterm_bash_history
  HISTFILESIZE=1000
  HISTSIZE=1000
  builtin history -r "$HISTFILE"
fi

if XDG_CACHE_HOME="$_axterm_bash_cache" XDG_STATE_HOME="$_axterm_bash_cache" \
   XDG_RUNTIME_DIR="$_axterm_bash_cache" \
   source "$_axterm_bash_dir/ble/ble.sh" --norc --inputrc=/dev/null --attach=none; then
  # macOS stty expects an explicit device when ble.sh redirects its stdout.
  function ble/bin/stty { /bin/stty -f /dev/tty "$@" 2>/dev/null; }
  bleopt term_stty_restore=1 history_share= history_limit_length=1000 complete_auto_history=1
  function _axterm_bash_enter {
    ble-bind -f 'C-m' accept-line
    ble-bind -f 'RET' accept-line
  }
  blehook/eval-after-load keymap_emacs _axterm_bash_enter
fi

BASH_COMPLETION_USER_FILE=/dev/null BASH_COMPLETION_USER_DIR="$_axterm_bash_dir/empty" \
  BASH_COMPLETION_COMPAT_DIR="$_axterm_bash_dir/empty" \
  source "$_axterm_bash_dir/bash-completion/bash_completion"
source "$_axterm_bash_dir/bash-completion/completions/git.bash"

export OSH="$_axterm_bash_dir/oh-my-bash"
OSH_THEME=axin
OSH_CUSTOM="$OSH/custom"
OSH_CACHE_DIR="$_axterm_bash_cache/oh-my-bash"
DISABLE_AUTO_UPDATE=true
aliases=()
plugins=()
completions=()
# /usr/bin/git is an Xcode installer stub on some macOS installations.
if [[ $(type -P git) == /usr/bin/git ]] && ! /usr/bin/xcode-select -p &>/dev/null; then
  SCM_CHECK=false
fi
source "$OSH/oh-my-bash.sh"
# Oh My Bash sets unlimited sizes. Keep the saved file and in-memory list bounded.
HISTFILESIZE=1000
HISTSIZE=1000

source "$_axterm_bash_dir/../terminal-pi/pi.bash"
unset _axterm_bash_dir _axterm_bash_cache _axterm_bash_history
