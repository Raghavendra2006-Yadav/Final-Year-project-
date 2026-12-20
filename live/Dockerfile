FROM node:24-bookworm-slim
WORKDIR /srv/live
COPY results/reddit.json /srv/results/reddit.json
COPY live/src src
COPY live/models models
COPY live/tools/*.mjs tools/
COPY live/drizzle drizzle
RUN node tools/build.mjs && mkdir /history && chown node:node /history
ENV TREND_DB=/history/forecast.sqlite
VOLUME ["/history"]
USER node
EXPOSE 5173
CMD ["node","tools/serve.mjs","dist/worker.mjs","--host","0.0.0.0"]
