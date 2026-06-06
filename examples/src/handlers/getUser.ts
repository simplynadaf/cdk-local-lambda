export const handler = async (event: any, context: any) => {
  const users: Record<string, any> = {
    "1": { id: "1", name: "Alice", email: "alice@example.com" },
    "2": { id: "2", name: "Bob", email: "bob@example.com" },
    "3": { id: "3", name: "Charlie", email: "charlie@example.com" },
  };

  const id = event.pathParameters?.id;
  const user = users[id];

  if (!user) {
    return {
      statusCode: 404,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ error: "User not found" }),
    };
  }

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(user),
  };
};
