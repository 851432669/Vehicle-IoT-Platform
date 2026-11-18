@echo off
pushd "%~dp0..\..\..\..\.."
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "%~dp0sender-server.mjs" --open
popd
