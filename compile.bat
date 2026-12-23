@echo off
cd /d "%~dp0"

set "RC=..\..\..\..\game\bin\win64\resourcecompiler.exe"

"%RC%" -i "practiceaim.js"
"%RC%" -i "practiceaim.xml"
"%RC%" -i "practiceaim_graph.xml"
"%RC%" -i "practiceaim_graph_lowfps.xml"
"%RC%" -i "practiceaim.css"

exit