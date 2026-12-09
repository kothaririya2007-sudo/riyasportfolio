#!/bin/bash
# Double-click on a Mac to open the portfolio. Nothing needs to be installed.
cd "$(dirname "$0")" || exit 1

echo "Starting the portfolio..."
echo "Keep this window open while you present. Close it when you are done."
echo

if /usr/bin/ruby -e "require 'webrick'" >/dev/null 2>&1; then
    /usr/bin/ruby serve.rb
elif command -v npm >/dev/null 2>&1; then
    npm install && npm run dev -- --open
else
    echo "Please install Node.js (the LTS button) from https://nodejs.org"
    echo "and then open this file again."
fi

echo
read -r -p "Press Return to close this window."
