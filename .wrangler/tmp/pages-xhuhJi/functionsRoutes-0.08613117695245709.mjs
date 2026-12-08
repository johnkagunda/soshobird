import { onRequestGet as __posts__id__js_onRequestGet } from "C:\\Users\\USER\\Desktop\\threads\\functions\\posts\\[id].js"

export const routes = [
    {
      routePath: "/posts/:id",
      mountPath: "/posts",
      method: "GET",
      middlewares: [],
      modules: [__posts__id__js_onRequestGet],
    },
  ]