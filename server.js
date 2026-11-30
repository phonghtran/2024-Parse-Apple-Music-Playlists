const express = require("express");

const app = express();
const path = require("path");

const { getGenreColors } = require("./handlers/util.handlers.js");
const {
  getTrackInfo,
  getTracks,
  dropTables,
  addToDatabase,
} = require("./handlers/db.handlers.js");
const {
  getXMLFiles,
  getFileContents,
} = require("./handlers/parse.handlers.js");
const {
  getMusicAge,
  getDiscovery,
  getYearsAgo,
  getPlaylistWeeks,
} = require("./handlers/insights.handlers.js");

// ******************************************
// ******************************************
// middleware for development-only routes
// ******************************************
// ******************************************
const requireDevelopment = (req, res, next) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).send('Page not found');
  }
  next();
};

// ******************************************
// ******************************************
//body parser
// ******************************************
// ******************************************
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// ******************************************
// ******************************************
// get track info
// ******************************************
// ******************************************

app.get("/getTrackInfo", (req, res) => {
  const params = req.query;
  getTrackInfo(req, res, params);
});

// ******************************************
// ******************************************
// db - Route to fetch data from the database
// ******************************************
// ******************************************

app.get("/tracks", (req, res) => {
  const params = req.query;
  getTracks(req, res, params);
});

// ******************************************
// ******************************************
// db drop
// ******************************************
// ******************************************

app.get("/drop", requireDevelopment, (req, res) => {
  const params = req.query;
  dropTables(req, res, params);
});

// ******************************************
// ******************************************
// colord and wuzzy
// ******************************************
// ******************************************

app.get("/colord", (req, res) => {
  const params = req.query;
  getGenreColors(req, res, params);
});

// ******************************************
// ******************************************
// load html files from public
// ******************************************
// ******************************************
app.use(express.static(path.join(__dirname, "public")));

app.set("view engine", "ejs");

// Make environment available to templates - ensure it's always defined
const nodeEnv = process.env.NODE_ENV || 'development';
app.locals.NODE_ENV = nodeEnv;
console.log('NODE_ENV set to:', nodeEnv);

// lets the nav partial highlight the current section and page
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});

app.get("/", (req, res) => {
  res.render("pages/index");
});

app.get("/songs", (req, res) => {
  res.render("pages/songs");
});

// Years Ago now lives on the This Week page; keep old links (and ?date=) working
app.get("/years-ago", (req, res) => {
  const q = new URLSearchParams(req.query).toString();
  res.redirect(301, q ? `/?${q}` : "/");
});

// Development-only routes (hidden in production)
app.get("/rebuild", requireDevelopment, (req, res) => {
  res.render("pages/rebuild");
});

app.get("/streaks", (req, res) => {
  res.render("pages/streaks");
});

app.get("/playlists", (req, res) => {
  res.render("pages/playlists");
});

app.get("/genres", (req, res) => {
  res.render("pages/genres");
});

app.get("/hot", (req, res) => {
  res.render("pages/hot");
});

app.get("/age", (req, res) => {
  res.render("pages/age");
});

app.get("/discovery", (req, res) => {
  res.render("pages/discovery");
});

app.get("/api/age", getMusicAge);
app.get("/api/discovery", getDiscovery);
app.get("/api/years-ago", getYearsAgo);
app.get("/api/playlist-weeks", getPlaylistWeeks);

app.get("/getXMLFiles", requireDevelopment, (req, res) => {
  getXMLFiles(req, res);
});

app.get("/getFileContents", requireDevelopment, (req, res) => {
  const params = req.query;
  getFileContents(req, res, params);
});

app.post("/write2", requireDevelopment, (req, res) => {
  const params = req.body;
  addToDatabase(req, res, params);
});

// ******************************************
// ******************************************
// live refresh (development only)
// ******************************************
// ******************************************
if (process.env.NODE_ENV !== 'production') {
  try {
    const livereload = require("livereload");
    const connectLiveReload = require("connect-livereload");

    const liveReloadServer = livereload.createServer();
    liveReloadServer.watch(__dirname + "/");

    app.use(connectLiveReload());

    liveReloadServer.server.once("connection", () => {
      setTimeout(() => {
        liveReloadServer.refresh("/");
      }, 100);
    });
  } catch (err) {
    console.log("Live reload not available in production");
  }
}

// ******************************************
// ******************************************
//config
// ******************************************
// ******************************************
const PORT = process.env.PORT || 8080;

// For Firebase App Hosting, export the app instead of listening
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

module.exports = app;