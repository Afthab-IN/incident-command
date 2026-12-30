import { Link } from 'react-router-dom';
import { useTitle } from '../app/hooks';

export default function NotFound() {
  useTitle('Not found');
  return (
    <div className="page notfound">
      <h1>No such page</h1>
      <p>
        Nothing lives at this address. <Link to="/">Back to the board</Link>.
      </p>
    </div>
  );
}
