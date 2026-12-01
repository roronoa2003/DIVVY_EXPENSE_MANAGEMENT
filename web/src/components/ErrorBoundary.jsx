import { Component } from 'react';
import { Alert, Button } from '@mui/material';

export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => this.setState({ failed: false })}>Retry</Button>}>
        Something went wrong while displaying this page.
      </Alert>
    );
  }
}
