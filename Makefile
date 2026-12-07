# Change the installed shell without rebuilding the ISO.
#
#   make check                 typecheck, tests and bundle
#   sudo make install          write /usr/share/infinityos/domicile/shell.js
#   make install DESTDIR=...   stage into a package/profile root
#   make install-iso           update the repository's ISO tree
#   make restart               end the session; the display manager starts it again
#
# `install` and `install-iso` build first.  The Domicile engine reads the shell
# once per session, so restart the session to pick it up.

PREFIX ?= /usr
DESTDIR ?=
ISO_ROOT ?= ../../iso/airootfs
SHELL_DIR := $(DESTDIR)$(PREFIX)/share/infinityos/domicile
ISO_SHELL_DIR := $(ISO_ROOT)$(PREFIX)/share/infinityos/domicile

.PHONY: build check install install-iso restart

build:
	npm run build

check:
	npm run check

install: build
	install -Dm644 dist/shell.js "$(SHELL_DIR)/shell.js"
	install -Dm644 mcp/infinity-shell-mcp.mjs "$(SHELL_DIR)/infinity-shell-mcp.mjs"
	@printf '%s\n' "Installed $(SHELL_DIR)/shell.js" \
		"Installed $(SHELL_DIR)/infinity-shell-mcp.mjs" \
		"Log out and back in, or run: make restart"

install-iso: build
	install -Dm644 dist/shell.js "$(ISO_SHELL_DIR)/shell.js"
	install -Dm644 mcp/infinity-shell-mcp.mjs "$(ISO_SHELL_DIR)/infinity-shell-mcp.mjs"
	@printf '%s\n' "Updated $(ISO_SHELL_DIR)/shell.js" \
		"Updated $(ISO_SHELL_DIR)/infinity-shell-mcp.mjs" \
		"An ISO built from this tree carries the new shell."

restart:
	@printf '%s\n' "Ending the current session (unsaved windows will close)…"
	loginctl terminate-session "$$XDG_SESSION_ID"
