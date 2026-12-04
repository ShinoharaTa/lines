import { Toast } from "@base-ui/react/toast";

// 画面の下に 1 行だけ出して、数秒で消すお知らせ
const notices = Toast.createToastManager();

export function notify(text: string) {
	notices.add({ title: text, timeout: 3000 });
}

function List() {
	const { toasts } = Toast.useToastManager();
	return toasts.map((t) => (
		<Toast.Root key={t.id} toast={t} className="toast">
			<Toast.Title>{t.title}</Toast.Title>
		</Toast.Root>
	));
}

export function Notices() {
	return (
		<Toast.Provider toastManager={notices}>
			<Toast.Portal>
				<Toast.Viewport className="toasts">
					<List />
				</Toast.Viewport>
			</Toast.Portal>
		</Toast.Provider>
	);
}
