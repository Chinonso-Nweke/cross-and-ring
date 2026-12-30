const { createApp } = require("./app");
const { app } = createApp({ site: process.env.SITE_URL || "" });
const port = process.env.PORT || 3000;
app.listen(port, () => console.log("tictactoe api on " + port));
