const { app } = require('electron')
if (process.env.ICL) app.commandLine.appendSwitch('ignore-connections-limit', process.env.ICL)
require('./main.js')
