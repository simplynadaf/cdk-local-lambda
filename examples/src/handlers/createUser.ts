export const handler = async (event: any, context: any) => {
  const body = JSON.parse(event.body || "{}");

  if (!body.name) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "name is required" }),
    };
  }

  const newUser = {
    id: String(Date.now()),
    name: body.name,
    email: body.email || null,
    createdAt: new Date().toISOString(),
  };

  return {
    statusCode: 201,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(newUser),
  };
};
