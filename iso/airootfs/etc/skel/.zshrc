# Infinity OS: zsh + starship. /bin/sh остаётся bash для системных скриптов.
export HISTFILE="$HOME/.zsh_history"
export HISTSIZE=50000
export SAVEHIST=50000
setopt HIST_IGNORE_ALL_DUPS HIST_REDUCE_BLANKS SHARE_HISTORY INC_APPEND_HISTORY

fpath=(/usr/share/zsh/site-functions $fpath)
autoload -Uz compinit && compinit -C

if [ -r /usr/share/zsh/plugins/zsh-autosuggestions/zsh-autosuggestions.zsh ]; then
    source /usr/share/zsh/plugins/zsh-autosuggestions/zsh-autosuggestions.zsh
fi
if [ -r /usr/share/zsh/plugins/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh ]; then
    source /usr/share/zsh/plugins/zsh-syntax-highlighting/zsh-syntax-highlighting.zsh
fi

ZSH_AUTOSUGGEST_HIGHLIGHT_STYLE='fg=#8b93a7'
HISTORY_SUBSTRING_SEARCH_ENSURE_UNIQUE=1

# Тема: палитра Infinity (акцент indigo, спокойный текст).
export STARSHIP_CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/starship.toml"
command -v starship >/dev/null 2>&1 && eval "$(starship init zsh)"
command -v zoxide   >/dev/null 2>&1 && eval "$(zoxide init zsh)"

alias ls='eza --icons --group-directories-first'
alias ll='eza -lah --icons --group-directories-first --git'
alias la='eza -a --icons --group-directories-first'
alias lt='eza --tree --level=2 --icons'
alias cat='bat --style=plain --paging=never'
alias grep='grep --color=auto'
alias df='df -h'
alias free='free -h'
alias ports='ss -tulpn'

export EDITOR=nano
export PAGER=less
export MANPAGER='sh -c "col -bx | bat -l man -p"'

# Мягкие подсказки, без «звёздных» задержек на слабых GPU/llvmpipe.
PROMPT_EOL_MARK=''
