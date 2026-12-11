import { TopBar } from "../TopBar";

export function ReaderLoading({ fileName }: { fileName: string }) {
  return (
    <>
      <TopBar fileName={fileName} />
      <div className="main">
        <main className="viewer">
          <section className="page">
            <p className="note" style={{ textAlign: "center", marginTop: 200 }}>
              Loading questions…
            </p>
          </section>
        </main>
      </div>
    </>
  );
}
