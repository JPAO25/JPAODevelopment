#!/usr/bin/env node
// Scaffold a project from the python-service stack adapter. Usage and behaviour: adapters/common/scaffold.mjs.
import { scaffold } from "../../common/scaffold.mjs";
scaffold(import.meta.url);
