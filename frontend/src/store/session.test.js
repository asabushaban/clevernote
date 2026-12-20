import { restoreUser } from "./session";
import { csrfFetch, restoreCSRF } from "./csrf";

jest.mock("./csrf");

test("session lookup waits for the CSRF cookie to be set", async () => {
  let finishRestore;
  restoreCSRF.mockReturnValueOnce(new Promise(resolve => {
    finishRestore = resolve;
  }));
  csrfFetch.mockResolvedValueOnce({ json: async () => ({ user: null }) });

  const pending = restoreUser()(jest.fn());
  expect(restoreCSRF).toHaveBeenCalledTimes(1);
  expect(csrfFetch).not.toHaveBeenCalled();

  finishRestore();
  await pending;
  expect(csrfFetch).toHaveBeenCalledWith("/api/session");
});
