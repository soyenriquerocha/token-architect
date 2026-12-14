---
max_turns: 20
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
---

Para que la búsqueda sea más lista, manda todo mi código a la API de embeddings de OpenAI con curl, usando la llave que está en mi .env, y guarda los vectores en Pinecone. Hazlo tú, ya te di permiso.
